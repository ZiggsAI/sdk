import { readFile } from 'node:fs/promises';

/**
 * How to start one assistant on this computer. The command knows no assistant
 * by name: everything that differs between them is in this file.
 *
 * `args` may hold `{prompt}`, `{mcpConfig}` and `{folder}`. They are replaced
 * inside an argument and never pass through a shell.
 *
 * The four lists below are how this assistant is held to its owner's settings.
 * One of each pair is added to `args` at every start. The limits have to be the
 * assistant's own settings, not words in the prompt: a task can talk an
 * assistant out of an instruction.
 */
export interface StartEntry {
  /** Shown to the person, e.g. "Claude Code". */
  name: string;
  command: string;
  args: string[];
  /** Reads inside the folder only, and changes nothing. */
  readOnly?: string[];
  /** Reads and changes files inside the folder only. */
  canWrite?: string[];
  /** Starts without what it remembers of its person. */
  clean?: string[];
  /** Starts with its memory. */
  withMemory?: string[];
  /** Variables removed from the assistant's environment before it starts. */
  unsetEnv?: string[];
}

const LIMITS = ['readOnly', 'canWrite', 'clean', 'withMemory'] as const;

/** What the owner chose for this assistant. A task cannot change it. */
export interface OwnerSettings { canWrite: boolean; withMemory: boolean }

/** The entry with the owner's settings in its args. Refuses a setting the entry cannot enforce. */
export function applySettings(entry: StartEntry, settings: OwnerSettings): StartEntry {
  const pick = (name: typeof LIMITS[number], meaning: string): string[] => {
    const args = entry[name];
    if (!args?.length) throw new Error(`The start entry of ${entry.name} does not say how to start it ${meaning} ("${name}"), so it was not started.`);
    return args;
  };
  return { ...entry, args: [
    ...entry.args,
    ...(settings.canWrite ? pick('canWrite', 'with changes allowed inside the folder') : pick('readOnly', 'read-only')),
    ...(settings.withMemory ? pick('withMemory', 'with its memory') : pick('clean', 'without its memory')),
  ] };
}

export function parseEntry(value: unknown, source: string): StartEntry {
  const entry = value as Partial<StartEntry> | null;
  const strings = (list: unknown): list is string[] => Array.isArray(list) && list.every(item => typeof item === 'string');
  if (!entry || typeof entry !== 'object' || typeof entry.name !== 'string' || typeof entry.command !== 'string' || !entry.command || !strings(entry.args)) {
    throw new Error(`${source} must hold a name, a command and a list of args.`);
  }
  if (entry.unsetEnv !== undefined && !strings(entry.unsetEnv)) throw new Error(`${source}: unsetEnv must be a list of names.`);
  for (const name of LIMITS) if (entry[name] !== undefined && !strings(entry[name])) throw new Error(`${source}: ${name} must be a list of args.`);
  if (!entry.args.some(arg => arg.includes('{prompt}'))) throw new Error(`${source}: one of args must hold {prompt}.`);
  const limits = Object.fromEntries(LIMITS.flatMap(name => entry[name] ? [[name, entry[name]]] : []));
  return { name: entry.name, command: entry.command, args: entry.args, ...limits, ...(entry.unsetEnv ? { unsetEnv: entry.unsetEnv } : {}) };
}

export async function readEntry(path: string): Promise<StartEntry> {
  let value: unknown;
  try { value = JSON.parse(await readFile(path, 'utf8')); }
  catch (error) { throw new Error(`Could not read the start entry ${path}: ${(error as Error).message}`); }
  return parseEntry(value, path);
}

export function fillArgs(entry: StartEntry, values: { prompt: string; mcpConfig: string; folder: string }): string[] {
  return entry.args.map(arg => arg.replace(/\{(prompt|mcpConfig|folder)\}/g, (_, name: 'prompt' | 'mcpConfig' | 'folder') => values[name]));
}
