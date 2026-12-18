import { execFile, spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';

export const onWindows = (platform: NodeJS.Platform = process.platform) => platform === 'win32';

// Characters cmd.exe acts on, even inside quotes.
const CMD_META = /([()\][%!^"`<>&|;, *?])/g;

/**
 * One argument as a program started through a .cmd file receives it.
 * Escaped twice: cmd.exe reads the line once, and the .cmd file reads its
 * arguments again where it hands them on (`%*`, as npm's own files do).
 */
export function cmdArgument(arg: string): string {
  // Backslashes before a quote, or at the end, are doubled so they stay backslashes.
  const quoted = `"${arg.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, '$1$1')}"`;
  return quoted.replace(CMD_META, '^$1').replace(CMD_META, '^$1');
}

/**
 * How to start `program` with `args` exactly as given. On Windows a .cmd or
 * .bat file only runs through cmd.exe, which reads the line itself: every
 * argument is quoted and escaped for it, so none is read as a command.
 */
export function startLine(program: string, args: string[], platform: NodeJS.Platform = process.platform): { command: string; args: string[]; verbatim: boolean } {
  if (!onWindows(platform) || !/\.(cmd|bat)$/i.test(program)) return { command: program, args, verbatim: false };
  const line = [program.replace(CMD_META, '^$1'), ...args.map(cmdArgument)].join(' ');
  return { command: process.env.ComSpec || 'cmd.exe', args: ['/d', '/s', '/c', `"${line}"`], verbatim: true };
}

/** Start a program with its own group of processes, so all of it can be ended together. */
export function spawnProgram(program: string, args: string[], options: SpawnOptions = {}): ChildProcess {
  const line = startLine(program, args);
  // On Windows a detached program gets a console window of its own; the tree is ended by its process id instead.
  return spawn(line.command, line.args, { ...options, detached: !onWindows(), windowsHide: true, windowsVerbatimArguments: line.verbatim });
}

/** Run a program to its end. True when it exits with 0 within `timeout`. */
export function answers(program: string, args: string[], env: NodeJS.ProcessEnv, timeout: number): Promise<boolean> {
  const line = startLine(program, args);
  return new Promise(done => {
    execFile(line.command, line.args, { env, timeout, windowsHide: true, windowsVerbatimArguments: line.verbatim }, error => done(!error)).stdin?.end();
  });
}

/**
 * End a program and everything it started. A gentle end asks first; on
 * Windows there is no such request for a program in a console, so it is ended at once.
 */
export function endTree(pid: number, gentle = false): Promise<void> {
  if (onWindows()) {
    return new Promise(done => execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => done()));
  }
  try { process.kill(-pid, gentle ? 'SIGTERM' : 'SIGKILL'); } catch { /* already gone */ }
  return Promise.resolve();
}
