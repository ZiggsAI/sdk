import { spawn } from 'node:child_process';
import { fillArgs, fillEnv, refuseUnheld, type StartEntry, type StartValues } from './entry.js';
import { findProgram } from './findProgram.js';

/** How long an assistant gets to close by itself before it is ended. */
const CLOSE_GRACE_MS = 3_000;
const KEPT_OUTPUT = 2_000;

export interface AssistantRun {
  /** Exit code, or null when a signal ended it. */
  code: number | null;
  /** The last of what it printed, for the person's own log. Never sent to Ziggs. */
  output: string;
}

/**
 * Start the assistant, wait until it has closed, and end it when `signal`
 * aborts. It runs in its own process group, so the programs it started end
 * with it. Rejects only when it could not be started.
 */
export async function startAssistant(input: StartValues & {
  entry: StartEntry;
  signal?: AbortSignal;
  env?: NodeJS.ProcessEnv;
  /** Told the process group once it runs. */
  onStart?: (group: number) => void;
}): Promise<AssistantRun> {
  const { entry, folder, signal } = input;
  const env = { ...(input.env ?? process.env) };
  for (const name of entry.unsetEnv ?? []) delete env[name];
  // Some assistants take their folder from PWD, which still names the folder standby was started in.
  Object.assign(env, fillEnv(entry, input), { PWD: folder });
  delete env.OLDPWD;
  await refuseUnheld(entry, folder);
  // Looked up at every start: an update can move it while standby stays on.
  const program = await findProgram(entry, env);
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = spawn(program, fillArgs(entry, input), {
      cwd: folder, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (child.pid !== undefined) input.onStart?.(child.pid);
    let output = '';
    const keep = (chunk: Buffer) => { output = (output + chunk.toString('utf8')).slice(-KEPT_OUTPUT); };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);

    const endGroup = (how: NodeJS.Signals) => {
      try { process.kill(-child.pid!, how); } catch { /* already gone */ }
    };
    let force: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      if (child.pid === undefined) return;
      endGroup('SIGTERM');
      force = setTimeout(() => endGroup('SIGKILL'), CLOSE_GRACE_MS);
    };
    signal?.addEventListener('abort', stop, { once: true });
    const done = () => {
      clearTimeout(force);
      signal?.removeEventListener('abort', stop);
      // Anything it left running would go on working with nobody watching.
      if (child.pid !== undefined) endGroup('SIGKILL');
    };
    child.once('error', error => { done(); reject(error); });
    child.once('close', code => { done(); resolve({ code, output }); });
  });
}
