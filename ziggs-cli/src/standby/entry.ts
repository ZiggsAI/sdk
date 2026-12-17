import { readFile } from 'node:fs/promises';

/**
 * How to start one assistant on this computer. The command knows no assistant
 * by name: everything that differs between them is in this file.
 *
 * `args` may hold `{prompt}` and `{mcpConfig}`. They are replaced inside an
 * argument and never pass through a shell.
 */
export interface StartEntry {
  /** Shown to the person, e.g. "Claude Code". */
  name: string;
  command: string;
  args: string[];
  /** Variables removed from the assistant's environment before it starts. */
  unsetEnv?: string[];
}

export function parseEntry(value: unknown, source: string): StartEntry {
  const entry = value as Partial<StartEntry> | null;
  const strings = (list: unknown): list is string[] => Array.isArray(list) && list.every(item => typeof item === 'string');
  if (!entry || typeof entry !== 'object' || typeof entry.name !== 'string' || typeof entry.command !== 'string' || !entry.command || !strings(entry.args)) {
    throw new Error(`${source} must hold a name, a command and a list of args.`);
  }
  if (entry.unsetEnv !== undefined && !strings(entry.unsetEnv)) throw new Error(`${source}: unsetEnv must be a list of names.`);
  if (!entry.args.some(arg => arg.includes('{prompt}'))) throw new Error(`${source}: one of args must hold {prompt}.`);
  return { name: entry.name, command: entry.command, args: entry.args, ...(entry.unsetEnv ? { unsetEnv: entry.unsetEnv } : {}) };
}

export async function readEntry(path: string): Promise<StartEntry> {
  let value: unknown;
  try { value = JSON.parse(await readFile(path, 'utf8')); }
  catch (error) { throw new Error(`Could not read the start entry ${path}: ${(error as Error).message}`); }
  return parseEntry(value, path);
}

export function fillArgs(entry: StartEntry, values: { prompt: string; mcpConfig: string }): string[] {
  return entry.args.map(arg => arg.replace(/\{(prompt|mcpConfig)\}/g, (_, name: 'prompt' | 'mcpConfig') => values[name]));
}
