import { access, constants } from 'node:fs/promises';
import { delimiter, extname, isAbsolute, join } from 'node:path';
import { fromHome, type StartEntry } from './entry.js';
import { answers, onWindows } from './processes.js';

const ANSWER_MS = 15_000;

/** On Windows `claude` is claude.exe or claude.cmd: the endings it runs, in its order. */
function withEndings(path: string, env: NodeJS.ProcessEnv): string[] {
  if (!onWindows() || extname(path)) return [path];
  const endings = (env.PATHEXT ?? env.Pathext ?? '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean);
  return endings.map(ending => path + ending.toLowerCase());
}

/**
 * Where this assistant's program is. A file of the right name is not enough:
 * a terminal can put its own stand-in on the PATH that finds nothing once that
 * terminal is gone. So each one has to answer, and the first that does is used.
 */
export async function findProgram(entry: StartEntry, env: NodeJS.ProcessEnv = process.env): Promise<string> {
  const path = env.PATH ?? env.Path ?? '';
  const places = [
    ...(isAbsolute(entry.command) ? [entry.command] : path.split(delimiter).filter(isAbsolute).map(folder => join(folder, entry.command))),
    ...(entry.lookIn ?? []).map(fromHome),
  ].flatMap(place => withEndings(place, env));
  // Windows has no mark for a program: there, being there is enough to try it.
  const runnable = onWindows() ? constants.F_OK : constants.X_OK;
  for (const place of new Set(places)) {
    if (!(await access(place, runnable).then(() => true, () => false))) continue;
    if (await answers(place, entry.check ?? ['--version'], env, ANSWER_MS)) return place;
  }
  throw new Error(`${entry.name} was not found on this computer ("${entry.command}").`);
}
