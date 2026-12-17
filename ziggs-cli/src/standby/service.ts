import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { configDir, normalizeApiBase } from '../keyStore.js';
import { parseEntry, readEntry, type OwnerSettings, type StartEntry } from './entry.js';

/** What the person chose when they turned standby on. */
export interface SavedStandby extends OwnerSettings {
  folder: string;
  entry: StartEntry;
  /** Set when the entry comes with the CLI. It is then read again, so an update of the CLI reaches it. */
  shipped?: string;
}

export interface Service {
  label: string;
  /** The choices. Kept apart from the folder the assistant works in. */
  settings: string;
  log: string;
  plist: string;
}

/** Runs `launchctl`. Replaced in tests. */
export type Launchctl = (...args: string[]) => Promise<{ ok: boolean; output: string }>;

const launchctl: Launchctl = (...args) => new Promise(done =>
  execFile('/bin/launchctl', args, (error, stdout, stderr) => done({ ok: !error, output: `${stdout}${stderr}`.trim() })));

const domain = () => `gui/${process.getuid!()}`;
const pause = (ms: number) => new Promise(done => setTimeout(done, ms));

/** One per saved sign-in: the same place and server `ziggs join` saves a key for. */
export function serviceFor(apiBase: string): Service {
  const home = resolve(configDir());
  const id = createHash('sha256').update(`${home}\n${normalizeApiBase(apiBase)}`).digest('hex').slice(0, 12);
  return {
    label: `com.ziggsai.standby.${id}`,
    settings: join(home, `standby-${id}.json`),
    log: join(home, `standby-${id}.log`),
    plist: join(homedir(), 'Library', 'LaunchAgents', `com.ziggsai.standby.${id}.plist`),
  };
}

async function save(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(`${path}.tmp`, content, { mode: 0o600 });
  await rename(`${path}.tmp`, path);
}

export async function readSaved(service: Service): Promise<SavedStandby> {
  let saved: SavedStandby;
  try { saved = JSON.parse(await readFile(service.settings, 'utf8')) as SavedStandby; }
  catch { throw new Error('Standby is not set up here. Turn it on with ziggs standby on.'); }
  return { ...saved, entry: saved.shipped ? await readEntry(saved.shipped) : parseEntry(saved.entry, service.settings) };
}

const xml = (text: string) => text.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

/** The login item. It holds no key: standby reads the saved one when it starts. */
export function plistFor(service: Service, program: string[], env: Record<string, string>): string {
  const strings = (list: string[]) => list.map(item => `    <string>${xml(item)}</string>`).join('\n');
  const pairs = Object.entries(env).map(([key, value]) => `    <key>${xml(key)}</key><string>${xml(value)}</string>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${service.label}</string>
  <key>ProgramArguments</key>
  <array>
${strings(program)}
  </array>
  <key>EnvironmentVariables</key>
  <dict>
${pairs}
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>ExitTimeOut</key><integer>30</integer>
  <key>StandardOutPath</key><string>${xml(service.log)}</string>
  <key>StandardErrorPath</key><string>${xml(service.log)}</string>
</dict>
</plist>
`;
}

export async function isOn(service: Service, run: Launchctl = launchctl): Promise<boolean> {
  return (await run('print', `${domain()}/${service.label}`)).ok;
}

/** Stop it and wait until it is gone: it ends a running assistant first. */
async function unload(service: Service, run: Launchctl): Promise<boolean> {
  if (!(await isOn(service, run))) return false;
  await run('bootout', `${domain()}/${service.label}`);
  for (let i = 0; i < 80; i++) {
    if (!(await isOn(service, run))) return true;
    await pause(500);
  }
  throw new Error('Standby did not stop. Try ziggs standby off again.');
}

/** Save the choices and start standby now and at every login. Returns whether it is waiting for tasks. */
export async function turnOn(input: {
  service: Service; saved: SavedStandby; program: string[]; env: Record<string, string>;
  run?: Launchctl; waitMs?: number;
}): Promise<{ waiting: boolean; log: string }> {
  const { service, run = launchctl } = input;
  await unload(service, run);
  await save(service.settings, `${JSON.stringify(input.saved, null, 2)}\n`);
  await save(service.log, '');
  await save(service.plist, plistFor(service, input.program, input.env));
  const started = await run('bootstrap', domain(), service.plist);
  if (!started.ok) {
    await rm(service.plist, { force: true });
    throw new Error(`Your Mac did not accept standby: ${started.output}`);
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
export async function turnOff(service: Service, run: Launchctl = launchctl): Promise<boolean> {
  const wasOn = await unload(service, run);
  const installed = !!(await stat(service.plist).catch(() => undefined));
  await rm(service.plist, { force: true });
  await rm(service.settings, { force: true });
  return wasOn || installed;
}
