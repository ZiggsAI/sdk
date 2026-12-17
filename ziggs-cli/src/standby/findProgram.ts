import { execFile } from 'node:child_process';
import { access, constants } from 'node:fs/promises';
import { delimiter, isAbsolute, join } from 'node:path';
import { fromHome, type StartEntry } from './entry.js';

const ANSWER_MS = 15_000;

/**
 * Where this assistant's program is. A file of the right name is not enough:
 * a terminal can put its own stand-in on the PATH that finds nothing once that
 * terminal is gone. So each one has to answer, and the first that does is used.
 */
export async function findProgram(entry: StartEntry, env: NodeJS.ProcessEnv = process.env): Promise<string> {
  const places = [
    ...(isAbsolute(entry.command) ? [entry.command] : (env.PATH ?? '').split(delimiter).filter(isAbsolute).map(folder => join(folder, entry.command))),
    ...(entry.lookIn ?? []).map(fromHome),
  ];
  for (const place of new Set(places)) {
    if (!(await access(place, constants.X_OK).then(() => true, () => false))) continue;
    const answers = await new Promise<boolean>(done => {
      execFile(place, entry.check ?? ['--version'], { env, timeout: ANSWER_MS }, error => done(!error)).stdin?.end();
    });
    if (answers) return place;
  }
  throw new Error(`${entry.name} was not found on this computer ("${entry.command}").`);
}
