import { spawn, type ChildProcess } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { rm } from 'node:fs/promises';
import { createConnection, createServer } from 'node:net';
import { join } from 'node:path';
import { configDir } from '../keyStore.js';
import { endTree, onWindows } from './processes.js';

/**
 * Where the program that keeps standby going answers. Windows starts it at
 * login and does nothing else for it: it starts standby again when it ends,
 * writes its log, and stops it when asked.
 */
export const keeperAddress = (label: string): string =>
  onWindows() ? `\\\\.\\pipe\\${label}` : join(configDir(), `${label}.sock`);

/** Send one word to the keeper and return its answer, or undefined when nobody answers. */
export function askKeeper(address: string, word: 'ping' | 'stop', timeoutMs: number): Promise<string | undefined> {
  return new Promise(done => {
    let answer = '';
    const socket = createConnection(address);
    const timer = setTimeout(() => { socket.destroy(); done(undefined); }, timeoutMs);
    socket.on('connect', () => socket.write(`${word}\n`));
    socket.on('data', chunk => { answer += chunk.toString('utf8'); });
    socket.on('error', () => { clearTimeout(timer); done(undefined); });
    socket.on('end', () => { clearTimeout(timer); done(answer.trim() || undefined); });
  });
}

export interface KeepInput {
  /** Standby itself. It is told `stop` through its IPC channel. */
  program: string[];
  env: NodeJS.ProcessEnv;
  log: string;
  address: string;
  restartMs?: number;
  /** How long standby gets to end its assistant and say so, before it is ended. */
  stopMs?: number;
}

/** Keep standby going until asked to stop. Resolves once it has stopped, or at once when another keeper is on. */
export async function keep(input: KeepInput): Promise<'stopped' | 'already on'> {
  if (await askKeeper(input.address, 'ping', 2_000)) return 'already on';
  // A socket file a killed keeper left answers nobody.
  if (!onWindows()) await rm(input.address, { force: true });
  const log = createWriteStream(input.log, { flags: 'a' });
  const note = (line: string) => log.write(`${new Date().toISOString()} ${line}\n`);
  let child: ChildProcess | undefined;
  let stopping: Promise<void> | undefined;
  let again: ReturnType<typeof setTimeout> | undefined;
  let finished!: () => void;
  const ended = new Promise<void>(done => { finished = done; });

  const start = () => {
    const [command, ...args] = input.program;
    // A group of its own, so a forced stop also ends the assistant it started. On Windows that would open a window.
    const started = spawn(command!, args, { env: input.env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], windowsHide: true, detached: !onWindows() });
    child = started;
    started.stdout!.pipe(log, { end: false });
    started.stderr!.pipe(log, { end: false });
    started.once('error', error => note(`standby could not start: ${error.message}`));
    started.once('exit', (code, signal) => {
      if (child === started) child = undefined;
      if (stopping) return;
      note(`standby ended (${code ?? signal}); starting it again in ${Math.round((input.restartMs ?? 30_000) / 1000)} s`);
      again = setTimeout(start, input.restartMs ?? 30_000);
    });
  };

  const stop = () => stopping ??= (async () => {
    clearTimeout(again);
    const running = child;
    if (running?.pid !== undefined && running.exitCode === null && running.signalCode === null) {
      const gone = new Promise<void>(done => running.once('exit', () => done()));
      try { running.send('stop'); } catch { /* its channel is closed */ }
      const inTime = await Promise.race([gone.then(() => true), new Promise<boolean>(done => setTimeout(() => done(false), input.stopMs ?? 30_000))]);
      if (!inTime) {
        note('standby did not stop in time; ending it');
        await endTree(running.pid);
        running.kill('SIGKILL');
        await gone;
      }
    }
    note('stopped');
  })();

  const server = createServer(socket => {
    socket.on('data', chunk => {
      const word = chunk.toString('utf8').trim();
      if (word === 'ping') socket.end('on\n');
      else if (word === 'stop') void stop().then(() => socket.end('stopped\n', () => { server.close(); finished(); }));
      else socket.end('?\n');
    });
    socket.on('error', () => { /* the asker went away */ });
  });
  await new Promise<void>((done, fail) => { server.once('error', fail); server.listen(input.address, () => done()); });
  for (const name of ['SIGINT', 'SIGTERM'] as const) process.once(name, () => void stop().then(() => { server.close(); finished(); }));
  start();
  await ended;
  await new Promise<void>(done => log.end(() => done()));
  return 'stopped';
}
