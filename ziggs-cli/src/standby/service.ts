import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { configDir, normalizeApiBase } from '../keyStore.js';
import { parseEntry, readEntry, type OwnerSettings, type StartEntry } from './entry.js';
import { launchd } from './launchd.js';
import { schtasks } from './schtasks.js';
import { systemd } from './systemd.js';

/** What the person chose when they turned standby on. */
export interface SavedStandby extends OwnerSettings {
  folder: string;
  entry: StartEntry;
  /** Set when the entry comes with the CLI. It is then read again, so an update of the CLI reaches it. */
  shipped?: string;
}

export interface Service {
  /** The name the system knows it by. */
  label: string;
  /** The choices. Kept apart from the folder the assistant works in. */
  settings: string;
  log: string;
  /** The file that makes the system start it at login. */
  item: string;
}

/** Runs a program of the system. Replaced in tests. */
export type Run = (program: string, args: string[]) => Promise<{ ok: boolean; output: string }>;

export const run: Run = (program, args) => new Promise(done =>
  execFile(program, args, (error, stdout, stderr) => done({ ok: !error, output: `${stdout}${stderr}`.trim() })));

/** What keeps standby going on one kind of system. */
export interface Manager {
  /** "your Mac", in "Your Mac did not accept standby". */
  system: string;
  /** It only starts the program at login, and `ziggs standby keep` does the rest. */
  supervised?: boolean;
  /** How its file is written, when the system reads only that. */
  itemEncoding?: 'utf16le';
  /** Where its file for this label goes. */
  itemPath(label: string): string;
  /** The file's text. It holds no key: standby reads the saved one when it starts. */
  item(service: Service, program: string[], env: Record<string, string>): string;
  /** Turned on, also when it is waiting to be started again. */
  isOn(service: Service): Promise<boolean>;
  /** Start it now and at every login. */
  start(service: Service): Promise<{ ok: boolean; output: string }>;
  /** Stop it now and at every login, and return once it is gone. */
  stop(service: Service): Promise<void>;
  /** Said after it is on, when this system can still stop it without asking. */
  caveat?(): Promise<string | undefined>;
  /** Said when its file is there but the system is not running it: where the person allows it. */
  notRunning?: string;
}

/** The manager of this system, or undefined where standby cannot stay on yet. */
export function managerHere(platform: NodeJS.Platform = process.platform): Manager | undefined {
  if (platform === 'darwin') return launchd(run);
  if (platform === 'linux') return systemd(run);
  if (platform === 'win32') return schtasks(run);
  return undefined;
}

export const pause = (ms: number) => new Promise(done => setTimeout(done, ms));

/** One per saved sign-in: the same place and server `ziggs join` saves a key for. */
export function serviceFor(apiBase: string, manager: Manager): Service {
  const home = resolve(configDir());
  const id = createHash('sha256').update(`${home}\n${normalizeApiBase(apiBase)}`).digest('hex').slice(0, 12);
  const label = `com.ziggsai.standby.${id}`;
  return { label, settings: join(home, `standby-${id}.json`), log: join(home, `standby-${id}.log`), item: manager.itemPath(label) };
}

async function save(path: string, content: string, encoding?: 'utf16le'): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(`${path}.tmp`, encoding ? `\ufeff${content}` : content, { mode: 0o600, encoding: encoding ?? 'utf8' });
  await rename(`${path}.tmp`, path);
}

export async function readSaved(service: Service): Promise<SavedStandby> {
  let saved: SavedStandby;
  try { saved = JSON.parse(await readFile(service.settings, 'utf8')) as SavedStandby; }
  catch { throw new Error('Standby is not set up here. Turn it on with ziggs standby on.'); }
  return { ...saved, entry: saved.shipped ? await readEntry(saved.shipped) : parseEntry(saved.entry, service.settings) };
}

/** Save the choices and start standby now and at every login. Returns whether it is waiting for tasks. */
export async function turnOn(input: {
  service: Service; manager: Manager; saved: SavedStandby; program: string[]; env: Record<string, string>;
  waitMs?: number;
}): Promise<{ waiting: boolean; log: string }> {
  const { service, manager } = input;
  if (await manager.isOn(service)) await manager.stop(service);
  await save(service.settings, `${JSON.stringify(input.saved, null, 2)}\n`);
  await save(service.log, '');
  await save(service.item, manager.item(service, input.program, input.env), manager.itemEncoding);
  const started = await manager.start(service);
  if (!started.ok) {
    await manager.stop(service).catch(() => {});
    await rm(service.item, { force: true });
    const system = manager.system[0]!.toUpperCase() + manager.system.slice(1);
    throw new Error(`${system} did not accept standby: ${started.output}`);
  }
  const until = Date.now() + (input.waitMs ?? 20_000);
  for (;;) {
    const log = await readFile(service.log, 'utf8').catch(() => '');
    if (log.includes(WAITING)) return { waiting: true, log };
    if (Date.now() > until) return { waiting: false, log };
    await pause(250);
  }
}

/** The line standby prints once it can take a task. */
export const WAITING = 'Waiting for tasks for';

/** Stop it now and at every login. Tasks wait in Ziggs. The choices are removed. */
export async function turnOff(service: Service, manager: Manager): Promise<boolean> {
  const wasOn = await manager.isOn(service);
  if (wasOn) await manager.stop(service);
  const installed = !!(await stat(service.item).catch(() => undefined));
  await rm(service.item, { force: true });
  await rm(service.settings, { force: true });
  return wasOn || installed;
}
