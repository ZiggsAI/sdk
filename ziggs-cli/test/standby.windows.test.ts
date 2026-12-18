// Run on Windows only. Everything here starts real programs through cmd.exe, taskkill and the Task Scheduler.
import { execFile, spawn } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findProgram } from '../src/standby/findProgram.js';
import { askKeeper, keep, keeperAddress } from '../src/standby/keep.js';
import { endLeftovers, noteStart } from '../src/standby/leftover.js';
import { spawnProgram } from '../src/standby/processes.js';
import { readConnectionEnv, writeRunConnection } from '../src/standby/runConnection.js';
import { schtasks } from '../src/standby/schtasks.js';
import { run, turnOff, turnOn, WAITING } from '../src/standby/service.js';
import { startAssistant } from '../src/standby/startAssistant.js';

const windows = { skip: process.platform !== 'win32' && 'Windows only' };
const folder = () => realpathSync(mkdtempSync(join(tmpdir(), 'standby-win-')));
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (what: () => boolean, ms = 10_000) => { for (const end = Date.now() + ms; !what() && Date.now() < end;) await new Promise(r => setTimeout(r, 100)); assert.ok(what()); };
const output = (child: ReturnType<typeof spawn>) => new Promise<string>(done => { let text = ''; child.stdout!.on('data', c => { text += c; }); child.once('close', () => done(text)); });

/** A .cmd that hands its arguments on the way npm's own files do. */
function shim(dir: string, name: string): string {
  writeFileSync(join(dir, 'echo.js'), 'console.log(JSON.stringify(process.argv.slice(2)))');
  const file = join(dir, `${name}.cmd`);
  writeFileSync(file, `@ECHO off\r\nSETLOCAL\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "${process.execPath}" "${join(dir, 'echo.js')}" %*\r\n`);
  return file;
}

const HARD = ['plain', 'two words', 'read it & del *', '{"autoMemoryEnabled":true}', '100%PATH%', '%%', 'end\\', 'q"uote', '^caret', '!bang!', '(paren)', '<in> | out', 'a=b,c;d', '', 'C:\\Program Files\\x\\', 'mcp_servers.ziggs={command=\'C:\\t\\ziggs-connection.cmd\',required=true}'];

test('a .cmd program gets every argument exactly as given', windows, async () => {
  const dir = folder();
  const got = JSON.parse(await output(spawnProgram(shim(dir, 'tool'), HARD, { stdio: ['ignore', 'pipe', 'pipe'] })));
  assert.deepEqual(got, HARD);
});

test('a program is found by its name with the endings Windows runs, and has to answer', windows, async () => {
  const dir = folder();
  shim(dir, 'helper');
  const found = await findProgram({ name: 'Helper', command: 'helper', args: ['{prompt}'] }, { ...process.env, PATH: dir, Path: dir });
  assert.equal(found.toLowerCase(), join(dir, 'helper.cmd').toLowerCase());
});

test('ending an assistant ends what it started too', windows, async () => {
  const cwd = folder();
  const stop = new AbortController();
  const script = 'const c=require("child_process").spawn(process.execPath,["-e","setInterval(()=>{},1e3)"]);require("fs").writeFileSync("pids",process.pid+" "+c.pid);setInterval(()=>{},1e3)';
  const running = startAssistant({ entry: { name: 'T', command: process.execPath, args: ['-e', script, '{prompt}'] }, folder: cwd, prompt: 'p', connection: '', mcpConfig: '', signal: stop.signal });
  await until(() => existsSync(join(cwd, 'pids')) && readFileSync(join(cwd, 'pids'), 'utf8').includes(' '));
  const pids = readFileSync(join(cwd, 'pids'), 'utf8').split(' ').map(Number);
  stop.abort(new Error('cancelled'));
  await running;
  await until(() => pids.every(pid => !alive(pid)));
});

test('the connection is a .cmd that reads its values from a file, and Claude Code is told to start it through cmd.exe', windows, async () => {
  const dir = folder();
  const run = { contextId: 'x1', attemptId: 'a1' } as never;
  const show = 'console.log(JSON.stringify(process.argv.slice(1)))';
  const { connection, mcpConfig } = await writeRunConnection(dir, { run, operatorKey: 'k 100%', agentId: 'me', apiBase: 'http://lab', cli: { command: process.execPath, args: ['-e', show, '--'] } });
  assert.match(connection, /\.cmd$/);
  const args = await new Promise<string[]>((done, fail) => execFile(process.env.ComSpec || 'cmd.exe', ['/d', '/c', connection], (error, out) => error ? fail(error) : done(JSON.parse(out))));
  assert.deepEqual(args.slice(0, 3), ['standby', 'connection', '--env-file']);
  const env: NodeJS.ProcessEnv = {};
  await readConnectionEnv(args[3]!, env);
  assert.equal(env.ZIGGS_OPERATOR_KEY, 'k 100%');
  assert.deepEqual(JSON.parse(env.ZIGGS_STANDBY_RUN!), run);
  const config = JSON.parse(readFileSync(mcpConfig, 'utf8'));
  assert.deepEqual(config.mcpServers.ziggs.args, ['/d', '/c', connection]);
});

test('what a killed standby left running is ended', windows, async t => {
  const home = folder();
  const before = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = home;
  const idle = spawn(process.execPath, ['-e', 'setInterval(()=>{},1e3)'], { stdio: 'ignore' });
  t.after(() => { idle.kill(); if (before === undefined) delete process.env.XDG_CONFIG_HOME; else process.env.XDG_CONFIG_HOME = before; });
  await noteStart(idle.pid!);
  const file = join(home, 'ziggs', 'standby-running', `${process.pid}-${idle.pid}.json`);
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), waiter: 99999999 }));
  assert.equal(await endLeftovers(), 1);
  await until(() => !alive(idle.pid!));
});

test('the keeper answers on a named pipe and stops standby through its channel', windows, async () => {
  const home = folder();
  const log = join(home, 'standby.log');
  const address = keeperAddress(`com.ziggsai.standby.test-${process.pid}`);
  const script = `console.log(${JSON.stringify(WAITING)}, process.pid); process.on('message', m => { if (m === 'stop') { console.log('asked to stop'); process.exit(0); } }); setInterval(() => {}, 1e3);`;
  const kept = keep({ program: [process.execPath, '-e', script], env: process.env, log, address, restartMs: 100 });
  const pids = () => [...readFileSync(log, 'utf8').matchAll(new RegExp(`${WAITING} (\\d+)`, 'g'))].map(m => Number(m[1]));
  await until(() => existsSync(log) && pids().length === 1);
  assert.equal(await askKeeper(address, 'ping', 2_000), 'on');
  process.kill(pids()[0]!);
  await until(() => pids().length === 2);
  assert.equal(await askKeeper(address, 'stop', 10_000), 'stopped');
  assert.equal(await kept, 'stopped');
  assert.match(readFileSync(log, 'utf8'), /asked to stop/);
});

test('the Task Scheduler takes the task, and off removes it', windows, async t => {
  const home = folder();
  const label = `com.ziggsai.standby.test-${process.pid}`;
  const service = { label, settings: join(home, 's.json'), log: join(home, 's.log'), item: join(home, 's.xml') };
  const manager = schtasks(run);
  // Stands in for the keeper: says it waits, and stays.
  const script = `require('fs').appendFileSync(${JSON.stringify(service.log)}, ${JSON.stringify(`${WAITING} me.\n`)}); setInterval(() => {}, 1e3);`;
  const saved = { folder: home, canWrite: false, withMemory: false, entry: { name: 'A', command: 'a', args: ['{prompt}'], readOnly: ['-r'], clean: ['-c'] } };
  const on = await turnOn({ service, manager, saved, program: [process.execPath, '-e', script], env: { PATH: process.env.PATH ?? '' }, waitMs: 15_000 });
  assert.equal((await run('schtasks', ['/Query', '/TN', `\\Ziggs\\${label}`])).ok, true);
  // A CI machine has nobody logged in, so a task for a logged-in person may not run there.
  t.diagnostic(`started without a login: ${on.waiting}`);
  assert.equal(await turnOff(service, manager), true);
  assert.equal((await run('schtasks', ['/Query', '/TN', `\\Ziggs\\${label}`])).ok, false);
  assert.equal(existsSync(service.item), false);
});
