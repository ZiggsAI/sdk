import { execFile } from 'node:child_process';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { configDir } from '../keyStore.js';
import { endTree, onWindows } from './processes.js';

/**
 * A waiting program that is killed cannot end the assistant it started. Its
 * claim on the task then lapses, and the next one would start a second
 * assistant beside the first. So each start is written down, and the next
 * waiting program ends what a dead one left.
 */
interface Started { waiter: number; group: number; since: string }

const place = () => join(configDir(), 'standby-running');

/** When a process started, or undefined when it is gone. Tells it apart from a later one with its number. */
const startedAt = (pid: number): Promise<string | undefined> => new Promise(done => {
  const [program, args] = onWindows()
    ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${pid} -ErrorAction Stop).StartTime.ToUniversalTime().ToString('o')`]]
    : ['ps', ['-o', 'lstart=', '-p', String(pid)]];
  execFile(program, args, { env: { ...process.env, LC_ALL: 'C' }, windowsHide: true }, (error, out) => done(error ? undefined : out.trim() || undefined));
});

/** Write down a started assistant. Returns how to cross it off when it has closed. */
export async function noteStart(group: number): Promise<() => Promise<void>> {
  const file = join(place(), `${process.pid}-${group}.json`);
  const since = await startedAt(group);
  if (!since) return async () => {};
  await mkdir(place(), { recursive: true, mode: 0o700 });
  await writeFile(file, JSON.stringify({ waiter: process.pid, group, since } satisfies Started), { mode: 0o600 });
  return () => rm(file, { force: true });
}

/** End the assistants of waiting programs that are gone. Returns how many it ended. */
export async function endLeftovers(): Promise<number> {
  let ended = 0;
  for (const name of await readdir(place()).catch(() => [])) {
    const file = join(place(), name);
    let left: Started;
    try { left = JSON.parse(await readFile(file, 'utf8')) as Started; } catch { await rm(file, { force: true }); continue; }
    if (left.waiter !== process.pid && await startedAt(left.waiter)) continue;
    if (Number.isInteger(left.group) && left.group > 1 && await startedAt(left.group) === left.since) {
      await endTree(left.group);
      ended++;
    }
    await rm(file, { force: true });
  }
  return ended;
}
