import { readdir, readFile, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The entries that come with the CLI. `--start codex` is `codex.json` here. */
const SHIPPED = fileURLToPath(new URL('../../entries/', import.meta.url));

/**
 * How to start one assistant on this computer. The command knows no assistant
 * by name: everything that differs between them is in this file.
 *
 * `args` may hold `{prompt}`, `{connection}`, `{mcpConfig}` and `{folder}`. They are replaced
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
  /** Full paths to try when `command` is not on the PATH or does not answer. `~/` is the home folder. */
  lookIn?: string[];
  /** Args that make it answer and close without starting work. A copy that fails them is skipped. */
  check?: string[];
  args: string[];
  /** Reads inside the folder only, and changes nothing. */
  readOnly?: string[];
  /** Reads and changes files inside the folder only. */
  canWrite?: string[];
  /** Starts without what it remembers of its person. */
  clean?: string[];
  /**
   * Files about its person that it reads even with `clean`. While one of them
   * has text in it, a clean start is refused. `~/` is the home folder.
   */
  alwaysReads?: string[];
  /**
   * It opens links that lead out of the folder, and nothing can be set against
   * that. A folder with such a link is then refused. Leave it out only after
   * trying one.
   */
  followsLinks?: boolean;
  /** Starts with its memory. */
  withMemory?: string[];
  /** Variables set for the assistant. Filled in like `args`. */
  env?: Record<string, string>;
  /** Variables removed from the assistant's environment before it starts. */
  unsetEnv?: string[];
}

const LIMITS = ['readOnly', 'canWrite', 'clean', 'withMemory'] as const;
const LISTS = ['lookIn', 'check', ...LIMITS, 'alwaysReads', 'unsetEnv'] as const;

/** What the owner chose for this assistant. A task cannot change it. */
export interface OwnerSettings { canWrite: boolean; withMemory: boolean }

/** The entry with the owner's settings in its args. Refuses a setting the entry cannot enforce. */
export function applySettings(entry: StartEntry, settings: OwnerSettings): StartEntry {
  const pick = (name: typeof LIMITS[number], meaning: string): string[] => {
    const args = entry[name];
    if (!args?.length) throw new Error(`The start entry of ${entry.name} does not say how to start it ${meaning} ("${name}"), so it was not started.`);
    return args;
  };
  const { alwaysReads, ...rest } = entry;
  return { ...rest, ...(alwaysReads && !settings.withMemory ? { alwaysReads } : {}), args: [
    ...entry.args,
    ...(settings.canWrite ? pick('canWrite', 'with changes allowed inside the folder') : pick('readOnly', 'read-only')),
    ...(settings.withMemory ? pick('withMemory', 'with its memory') : pick('clean', 'without its memory')),
  ] };
}

/** `~/` is the home folder; nothing else is filled in. */
export const fromHome = (path: string): string => path.startsWith('~/') ? join(homedir(), path.slice(2)) : path;

/** A link in the folder that leads out of it. */
async function linkOut(folder: string, root = folder): Promise<string | undefined> {
  for (const item of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, item.name);
    if (item.isDirectory()) {
      const found = await linkOut(path, root);
      if (found) return found;
    } else if (item.isSymbolicLink()) {
      // One that leads nowhere now can lead somewhere later.
      const target = await realpath(path).catch(() => undefined);
      if (!target || (target !== root && !target.startsWith(root + sep))) return path;
    }
  }
  return undefined;
}

/**
 * Throws when this assistant cannot be held to its owner's settings here.
 * Checked at every start: what it depends on can change while standby is on.
 */
export async function refuseUnheld(entry: StartEntry, folder: string): Promise<void> {
  for (const path of entry.alwaysReads ?? []) {
    const text = await readFile(fromHome(path), 'utf8').catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return '';
      throw error;
    });
    if (text.trim()) throw new Error(`${entry.name} always reads ${path}, so it cannot start without its memory. Use --with-memory, or empty that file.`);
  }
  const link = entry.followsLinks && await linkOut(folder);
  if (link) throw new Error(`${entry.name} follows links, and ${link} leads out of its folder or nowhere. Remove that link or pick another folder.`);
}

export function parseEntry(value: unknown, source: string): StartEntry {
  const entry = value as Partial<StartEntry> | null;
  const strings = (list: unknown): list is string[] => Array.isArray(list) && list.every(item => typeof item === 'string');
  if (!entry || typeof entry !== 'object' || typeof entry.name !== 'string' || typeof entry.command !== 'string' || !entry.command || !strings(entry.args)) {
    throw new Error(`${source} must hold a name, a command and a list of args.`);
  }
  for (const name of LISTS) if (entry[name] !== undefined && !strings(entry[name])) throw new Error(`${source}: ${name} must be a list of text.`);
  if (entry.env !== undefined && (!entry.env || typeof entry.env !== 'object' || !strings(Object.values(entry.env)))) throw new Error(`${source}: env must hold names with text.`);
  if (entry.followsLinks !== undefined && typeof entry.followsLinks !== 'boolean') throw new Error(`${source}: followsLinks must be true or false.`);
  const unknown = Object.keys(entry).find(key => !['name', 'command', 'args', 'env', 'followsLinks', ...LISTS].includes(key));
  if (unknown) throw new Error(`${source}: "${unknown}" is not part of a start entry.`);
  if (!entry.args.some(arg => arg.includes('{prompt}'))) throw new Error(`${source}: one of args must hold {prompt}.`);
  const lists = Object.fromEntries(LISTS.flatMap(name => entry[name] ? [[name, entry[name]]] : []));
  return { name: entry.name, command: entry.command, args: entry.args, ...lists, ...(entry.env ? { env: entry.env } : {}), ...(entry.followsLinks ? { followsLinks: true } : {}) };
}

/** The names `--start` takes without a file. */
export async function shippedEntries(): Promise<string[]> {
  return (await readdir(SHIPPED)).filter(file => file.endsWith('.json')).map(file => file.slice(0, -5)).sort();
}

/** An entry that comes with the CLI, by name, or the person's own file. */
export async function readEntry(start: string): Promise<StartEntry> {
  const known = await shippedEntries();
  const path = known.includes(start) ? join(SHIPPED, `${start}.json`) : resolve(start);
  let value: unknown;
  try { value = JSON.parse(await readFile(path, 'utf8')); }
  catch (error) { throw new Error(`Could not read the start entry ${path}: ${(error as Error).message}. Without a file, --start takes ${known.join(' or ')}.`); }
  const entry = parseEntry(value, path);
  // A path in the file means a path next to the file, not next to wherever this runs.
  return entry.command.startsWith('.') ? { ...entry, command: resolve(dirname(path), entry.command) } : entry;
}

/** What an entry's args may name. */
export interface StartValues {
  prompt: string;
  /** A program that is the assistant's Ziggs connection: an MCP server on stdio. */
  connection: string;
  /** A file that names that program the way Claude Code reads it: `{"mcpServers": ...}`. */
  mcpConfig: string;
  folder: string;
}

const fill = (text: string, values: StartValues): string =>
  text.replace(/\{(prompt|connection|mcpConfig|folder)\}/g, (_, name: keyof StartValues) => values[name]);

export const fillArgs = (entry: StartEntry, values: StartValues): string[] => entry.args.map(arg => fill(arg, values));

export const fillEnv = (entry: StartEntry, values: StartValues): Record<string, string> =>
  Object.fromEntries(Object.entries(entry.env ?? {}).map(([name, value]) => [name, fill(value, values)]));
