import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createInterface } from 'node:readline';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, existsSync, realpathSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applySettings, fillArgs, parseEntry, readEntry, refuseUnheld, shippedEntries } from '../src/standby/entry.js';
import { findProgram } from '../src/standby/findProgram.js';
import { serveRunConnection, writeRunConnection } from '../src/standby/runConnection.js';
import { endedTask, recordedOrLogged, startPrompt, tasksToStart, waitsForCheck } from '../src/standby/runStandby.js';
import { reportClosedStart } from '../src/standby/closedStart.js';
import { getBackendUrl } from '@ziggs-ai/api-client';
import { writeStoredKey } from '../src/keyStore.js';
import { keepKeyFresh } from '../src/standby/freshKey.js';
import { workFolder } from '../src/commands/standby.js';
import { readSaved, turnOff, turnOn, WAITING } from '../src/standby/service.js';
import { launchd } from '../src/standby/launchd.js';
import { systemd, unitWord } from '../src/standby/systemd.js';
import { packValues, schtasks, unpackValues, windowsArgument } from '../src/standby/schtasks.js';
import { askKeeper, keep } from '../src/standby/keep.js';
import { startLine } from '../src/standby/processes.js';
import { endLeftovers, noteStart } from '../src/standby/leftover.js';
import { startAssistant } from '../src/standby/startAssistant.js';

const node = (script: string) => ({ name: 'Test', command: process.execPath, args: ['-e', script, '{prompt}', '{mcpConfig}'] });
const folder = () => realpathSync(mkdtempSync(join(tmpdir(), 'standby-test-')));
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (what: () => boolean) => { for (let i = 0; i < 100 && !what(); i++) await new Promise(r => setTimeout(r, 50)); assert.ok(what()); };

test('an entry needs a command and a place for the prompt, and its values never reach a shell', () => {
  assert.throws(() => parseEntry({ name: 'A', command: 'a', args: ['-p'] }, 'a.json'), /\{prompt\}/);
  assert.throws(() => parseEntry({ name: 'A', args: ['{prompt}'] }, 'a.json'), /a\.json/);
  const entry = parseEntry({ name: 'A', command: 'a', args: ['-p', '{prompt}', '--config={mcpConfig}'] }, 'a.json');
  assert.deepEqual(fillArgs(entry, { prompt: '$(x) {mcpConfig}', mcpConfig: '/c', folder: '/f' }), ['-p', '$(x) {mcpConfig}', '--config=/c']);
});

test('only an active task assigned to this assistant starts it; a message never does', () => {
  const mine = { taskId: 't1', assigneeId: 'me', state: 'active' };
  const wake = (result: unknown) => ({ type: 'task_result', result });
  assert.deepEqual(tasksToStart({ type: 'batch', events: [wake(mine), wake({ ...mine, assigneeId: 'other' }), wake({ ...mine, state: 'completed' }), { type: 'message', taskId: 't2' }] }, 'me'), [mine]);
  assert.deepEqual(tasksToStart({ type: 'message', taskId: 't1' }, 'me'), []);
  assert.match(startPrompt('t1'), /t1/);
  assert.match(startPrompt('t1'), /Read it with your Ziggs tools, do it, and record its result/);
  assert.match(startPrompt('t1'), /nextCheckAt set to when you look again/);
});

test('the assistant runs in the folder, with the variables its entry sets and without those it removes, and its exit code comes back', async () => {
  const cwd = folder();
  const entry = { ...node('require("fs").writeFileSync("seen", process.cwd() + "|" + process.argv[1] + "|" + process.env.DROP_ME + "|" + process.env.ADDED + "|" + process.env.PWD); process.exit(3)'), unsetEnv: ['DROP_ME'], env: { ADDED: 'at {connection}' } };
  const ended = await startAssistant({ entry, folder: cwd, prompt: 'do it', connection: '/x', mcpConfig: '/c', env: { ...process.env, DROP_ME: '1' } });
  assert.equal(ended.code, 3);
  assert.equal(readFileSync(join(cwd, 'seen'), 'utf8'), `${cwd}|do it|undefined|at /x|${cwd}`);
});

test('a program that is not there rejects instead of looking like a finished run', async () => {
  await assert.rejects(startAssistant({ entry: { name: 'A', command: '/nope/assistant', args: ['{prompt}'] }, folder: folder(), prompt: '', connection: '', mcpConfig: '' }), /was not found/);
});

test('ending it also ends what it started, even when it ignores the first request', async () => {
  const cwd = folder();
  const stop = new AbortController();
  const script = 'process.on("SIGTERM",()=>{});const c=require("child_process").spawn(process.execPath,["-e","process.on(\'SIGTERM\',()=>{});setInterval(()=>{},1e3)"]);require("fs").writeFileSync("pids",process.pid+" "+c.pid);setInterval(()=>{},1e3)';
  const run = startAssistant({ entry: node(script), folder: cwd, prompt: '', connection: '', mcpConfig: '', signal: stop.signal });
  await until(() => existsSync(join(cwd, 'pids')) && readFileSync(join(cwd, 'pids'), 'utf8').includes(' '));
  const pids = readFileSync(join(cwd, 'pids'), 'utf8').split(' ').map(Number);
  stop.abort(new Error('cancelled'));
  assert.equal((await run).code, null);
  await until(() => pids.every(pid => !alive(pid)));
});

test('the connection it gets is one program that names the run, and it refuses to serve without one', async () => {
  const run = { contextId: 'x1', attemptId: 'a1', actorId: "it's me" } as never;
  const place = folder();
  const show = 'console.log(JSON.stringify([process.argv.slice(1), process.env.ZIGGS_STANDBY_RUN, process.env.ZIGGS_OPERATOR_KEY]))';
  const { connection, mcpConfig } = await writeRunConnection(place, { run, operatorKey: 'k', agentId: 'me', apiBase: 'http://lab', cli: { command: process.execPath, args: ['-e', show, '--'] } });
  const [args, named, key] = JSON.parse(execFileSync(connection, { encoding: 'utf8' })) as [string[], string, string];
  assert.deepEqual(args, ['standby', 'connection']);
  assert.deepEqual(JSON.parse(named), run);
  assert.equal(key, 'k');
  assert.deepEqual(JSON.parse(readFileSync(mcpConfig, 'utf8')), { mcpServers: { ziggs: { command: connection } } });
  assert.equal(statSync(connection).mode & 0o077, 0);
  await assert.rejects(serveRunConnection({}), /standby run/);
  await assert.rejects(serveRunConnection({ ZIGGS_STANDBY_RUN: '{"contextId":"x1"}' }), /missing/);
});

test('a copy that does not answer is skipped for one that does, on the PATH or in a place the entry names', async () => {
  const [stand, real] = [folder(), folder()];
  const put = (where: string, code: number) => { const file = join(where, 'helper'); writeFileSync(file, `#!/bin/sh\nexit ${code}\n`, { mode: 0o755 }); return file; };
  put(stand, 1);
  const found = put(real, 0);
  const entry = { name: 'Helper', command: 'helper', args: ['{prompt}'] };
  assert.equal(await findProgram(entry, { PATH: `${stand}:${real}` }), found);
  assert.equal(await findProgram({ ...entry, lookIn: [found] }, { PATH: stand }), found);
  await assert.rejects(findProgram(entry, { PATH: stand }), /Helper was not found/);
});

test('every entry that comes with the CLI says how it is held to each setting, and has the Ziggs connection', async () => {
  assert.deepEqual(await shippedEntries(), ['claude-code', 'codex']);
  for (const name of await shippedEntries()) {
    const entry = await readEntry(name);
    for (const canWrite of [true, false]) for (const withMemory of [true, false]) {
      const { args } = applySettings(entry, { canWrite, withMemory });
      assert.ok(args.some(arg => /\{(connection|mcpConfig)\}/.test(arg)), name);
    }
  }
});

test('a clean start is refused while the assistant would still read about its person', async () => {
  const about = join(folder(), 'ABOUT.md');
  const entry = parseEntry({ name: 'A', command: 'a', args: ['{prompt}'], readOnly: ['-r'], clean: ['-c'], withMemory: ['-m'], alwaysReads: [about] }, 'a.json');
  const clean = applySettings(entry, { canWrite: false, withMemory: false });
  await refuseUnheld(clean, folder());
  writeFileSync(about, 'lives in Seoul');
  await assert.rejects(refuseUnheld(clean, folder()), /--with-memory/);
  await refuseUnheld(applySettings(entry, { canWrite: false, withMemory: true }), folder());
});

test('an assistant that follows links is not started in a folder with a link out of it', async () => {
  const work = folder();
  mkdirSync(join(work, 'deep'));
  writeFileSync(join(work, 'notes'), 'x');
  symlinkSync(join(work, 'notes'), join(work, 'deep', 'inside'));
  const entry = parseEntry({ name: 'A', command: 'a', args: ['{prompt}'], followsLinks: true }, 'a.json');
  await refuseUnheld(entry, work);
  symlinkSync(folder(), join(work, 'deep', 'out'));
  await assert.rejects(refuseUnheld(entry, work), /deep\/out leads out/);
  await refuseUnheld({ ...entry, followsLinks: false }, work);
});

test('another assistant is added with a file, and a misspelled limit in it is refused', async () => {
  const file = join(folder(), 'mine.json');
  writeFileSync(file, JSON.stringify({ name: 'Mine', command: './mine', args: ['{prompt}'], readOnly: ['-r'] }));
  assert.equal((await readEntry(file)).command, join(file, '..', 'mine'));
  writeFileSync(file, JSON.stringify({ name: 'Mine', command: 'mine', args: ['{prompt}'], readonly: ['-r'] }));
  await assert.rejects(readEntry(file), /"readonly" is not part of a start entry/);
  await assert.rejects(readEntry('cursor'), /claude-code or codex/);
});

test('only the end of a task it gave starts it for an ending', () => {
  const wake = (kind: string) => ({ type: 'resource_changed', resource: { taskId: 't9', executionContext: { action: { kind } } } });
  assert.equal(endedTask(wake('task-outcome')), 't9');
  assert.equal(endedTask(wake('agreement')), undefined);
  assert.equal(endedTask({ type: 'message', taskId: 't9' }), undefined);
  assert.match(startPrompt('t9', 'ended'), /t9, which you gave, has ended/);
});

test('a call goes out with the key of this moment, and nobody else\'s call is touched', async t => {
  const home = folder();
  const key = (secondsLeft: number, n: number) => `${Buffer.from('{}').toString('base64url')}.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + secondsLeft, n })).toString('base64url')}.s`;
  const [old, next] = [key(60, 1), key(3600, 2)];
  const before = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = home;
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; if (before === undefined) delete process.env.XDG_CONFIG_HOME; else process.env.XDG_CONFIG_HOME = before; });
  const base = getBackendUrl();
  writeStoredKey(base, { operatorKey: old, refreshToken: 'r1', clientId: 'c' });
  const sent: string[] = [];
  globalThis.fetch = (async (input: string, init?: RequestInit) => {
    if (String(input).endsWith('/oauth/token')) { sent.push('renew'); return Response.json({ access_token: next, refresh_token: 'r2' }); }
    sent.push(new Headers(init?.headers).get('authorization')!.slice(7));
    return Response.json({});
  }) as typeof fetch;
  keepKeyFresh({});
  const call = (url: string, bearer: string) => fetch(url, { headers: { Authorization: `Bearer ${bearer}` } });
  await call(`${base}/tasks`, old);
  await call(`${base}/tasks`, old);
  await call(`${base}/tasks`, 'someone-else');
  await call('https://elsewhere.example/', old);
  assert.deepEqual(sent, ['renew', next, next, 'someone-else', old]);
});

test('the connection of a started assistant answers with the key ziggs join saved', async t => {
  const home = folder();
  const before = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = home;
  const base = 'http://127.0.0.1:9';
  writeStoredKey(base, { operatorKey: 'saved-key' });
  if (before === undefined) delete process.env.XDG_CONFIG_HOME; else process.env.XDG_CONFIG_HOME = before;
  const { ZIGGS_OPERATOR_KEY: _key, ...rest } = process.env;
  const child = spawn(process.execPath, ['--import', 'tsx/esm', new URL('../src/index.ts', import.meta.url).pathname, 'standby', 'connection'], {
    env: { ...rest, XDG_CONFIG_HOME: home, ZIGGS_API_URL: base, ZIGGS_AGENT_ID: 'me', ZIGGS_STANDBY_RUN: JSON.stringify({ contextId: 'x', attemptId: 'y', actorId: 'me' }) },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  t.after(() => child.kill('SIGKILL'));
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } })}\n`);
  const first = await Promise.race([once(child.stdout, 'data').then(([data]) => String(data)), once(child, 'exit').then(() => 'it closed')]);
  assert.match(first, /"serverInfo"/);
});

test('a started assistant\'s tool calls carry the run and attempt it was started with', async t => {
  const seen: Array<{ url?: string; work: unknown; attempt: unknown }> = [];
  const api = createServer((req, res) => {
    seen.push({ url: req.url, work: req.headers['x-ziggs-execution'], attempt: req.headers['x-ziggs-attempt'] });
    req.resume().on('end', () => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ taskId: 't1', task: { taskId: 't1' }, artifactId: 'a1' })); });
  });
  await new Promise<void>(done => api.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${(api.address() as { port: number }).port}`;
  const child = spawn(process.execPath, [new URL('../dist/index.js', import.meta.url).pathname, 'standby', 'connection'], {
    env: { PATH: process.env.PATH, XDG_CONFIG_HOME: folder(), ZIGGS_API_URL: base, ZIGGS_OPERATOR_KEY: 'k', ZIGGS_AGENT_ID: 'me', ZIGGS_STANDBY_RUN: JSON.stringify({ contextId: 'xec-run', attemptId: 'held', actorId: 'me' }) },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  t.after(() => { child.kill('SIGKILL'); api.close(); });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const ask = async (id: number, method: string, params: unknown) => {
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return JSON.parse((await lines.next()).value as string);
  };
  await ask(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
  for (const [id, extra] of [[2, {}], [3, { executionContextId: 'xec-run' }]] as const) {
    seen.length = 0;
    await ask(id, 'tools/call', { name: 'ziggs_task_replace_plan', arguments: { taskId: 't1', steps: [{ description: 'one' }], ...extra } });
    const change = seen.find(r => r.url?.startsWith('/tasks/t1'));
    assert.deepEqual([change?.work, change?.attempt], ['xec-run', 'held']);
  }
});

test('the owner\'s settings are added at every start, and one the entry cannot enforce stops it', () => {
  const entry = parseEntry({ name: 'A', command: 'a', args: ['{prompt}'], readOnly: ['--read', '{folder}'], canWrite: ['--write'], clean: ['--clean'] }, 'a.json');
  assert.deepEqual(applySettings(entry, { canWrite: false, withMemory: false }).args, ['{prompt}', '--read', '{folder}', '--clean']);
  assert.deepEqual(applySettings(entry, { canWrite: true, withMemory: false }).args, ['{prompt}', '--write', '--clean']);
  assert.throws(() => applySettings(entry, { canWrite: false, withMemory: true }), /withMemory/);
  assert.throws(() => applySettings(parseEntry({ name: 'A', command: 'a', args: ['{prompt}'] }, 'a.json'), { canWrite: false, withMemory: false }), /readOnly/);
});

test('turning it on saves the choices and a login item without the key; turning it off removes both', async t => {
  const home = folder();
  const service = { label: 'com.ziggsai.standby.test', settings: join(home, 's.json'), log: join(home, 's.log'), item: join(home, 'agents', 's.plist') };
  const calls: string[] = [];
  let loaded = false;
  const manager = launchd(async (_, args) => {
    calls.push(args[0]!);
    if (args[0] === 'print') return { ok: loaded, output: '' };
    loaded = args[0] === 'bootstrap';
    if (loaded) writeFileSync(service.log, `${WAITING} me.`);
    return { ok: true, output: '' };
  }, () => 501);
  const saved = { folder: home, canWrite: false, withMemory: false, entry: { name: 'A & B', command: 'a', args: ['{prompt}'], readOnly: ['-r'], clean: ['-c'] } };
  const on = { service, manager, saved, program: ['node', 'a&b.js'], env: { PATH: '/bin' } };
  assert.equal((await turnOn(on)).waiting, true);
  assert.deepEqual(await readSaved(service), saved);
  const plist = readFileSync(service.item, 'utf8');
  assert.match(plist, /a&amp;b\.js/);
  assert.match(plist, /<key>RunAtLoad<\/key><true\/>/);
  // On again with other choices: the old one is stopped first.
  calls.length = 0;
  await turnOn({ ...on, saved: { ...saved, canWrite: true } });
  assert.deepEqual(calls.filter(call => call !== 'print'), ['bootout', 'bootstrap']);
  assert.equal((await readSaved(service)).canWrite, true);
  assert.equal(await turnOff(service, manager), true);
  assert.equal(existsSync(service.item) || existsSync(service.settings), false);
  assert.equal(await turnOff(service, manager), false);
  await assert.rejects(readSaved(service), /ziggs standby on/);
});

test('a login item the system refuses leaves nothing behind that starts later', async () => {
  const home = folder();
  const service = { label: 'x', settings: join(home, 's.json'), log: join(home, 's.log'), item: join(home, 's.plist') };
  const manager = launchd(async (_, args) => ({ ok: false, output: args[0] === 'bootstrap' ? 'refused' : '' }), () => 501);
  await assert.rejects(turnOn({ service, manager, saved: {} as never, program: [], env: {} }), /Your Mac did not accept standby: refused/);
  assert.equal(existsSync(service.item), false);
});

test('on Linux it is a user service of systemd that starts at login, and its words reach the program as they are', async () => {
  const home = folder();
  const service = { label: 'com.ziggsai.standby.test', settings: join(home, 's.json'), log: join(home, 'a 50% log'), item: join(home, 'units', 's.service') };
  const calls: string[][] = [];
  let state = { enabled: false, active: false };
  const manager = systemd(async (program, args) => {
    calls.push([program, ...args]);
    const verb = args[1];
    if (verb === 'is-enabled') return { ok: state.enabled, output: '' };
    if (verb === 'is-active') return { ok: state.active, output: '' };
    if (verb === 'enable') { state = { enabled: true, active: true }; writeFileSync(service.log, `${WAITING} me.`); }
    if (verb === 'disable') state = { enabled: false, active: false };
    return { ok: true, output: '' };
  }, async () => false);
  const saved = { folder: home, canWrite: false, withMemory: false, entry: { name: 'A', command: 'a', args: ['{prompt}'], readOnly: ['-r'], clean: ['-c'] } };
  const program = [process.execPath, '-e', 'console.log(JSON.stringify(process.argv.slice(1)), process.env.ODD)', 'say "hi" \\ $HOME 100% done'];
  const env = { ODD: 'a "b" $c %d' };
  assert.equal((await turnOn({ service, manager, saved, program, env })).waiting, true);
  assert.deepEqual(calls.filter(call => call[0] === 'systemctl').map(call => call.slice(1, 3)).slice(-2), [['--user', 'daemon-reload'], ['--user', 'enable']]);
  const unit = readFileSync(service.item, 'utf8');
  assert.match(unit, /^WantedBy=default\.target$/m);
  assert.match(unit, /^Restart=always$/m);
  assert.match(unit, /^KillMode=mixed$/m);
  assert.match(unit, /^StandardOutput=append:.*a 50%% log$/m);
  assert.match(await manager.caveat!() ?? '', /loginctl enable-linger/);
  assert.ok(unit.includes('Environment="ODD=a \\"b\\" $c %%d"'));
  assert.equal(await turnOff(service, manager), true);
  assert.equal(existsSync(service.item), false);
  assert.equal(await turnOff(service, manager), false);
});

test('a unit word is quoted, and systemd fills nothing into it', () => {
  assert.equal(unitWord('a "b" \\ $HOME 50%'), '"a \\"b\\" \\\\ $$HOME 50%%"');
  assert.equal(unitWord('$HOME', false), '"$HOME"');
});

test('a folder that holds the saved key is refused, also through a link', () => {
  const home = folder();
  mkdirSync(join(home, 'keys')); mkdirSync(join(home, 'work')); symlinkSync(home, join(home, 'work', 'up'));
  assert.equal(workFolder(join(home, 'work'), join(home, 'keys')), join(home, 'work'));
  assert.throws(() => workFolder(home, join(home, 'keys')), /holds your Ziggs key/);
  assert.throws(() => workFolder(join(home, 'keys'), join(home, 'keys')), /holds your Ziggs key/);
  assert.throws(() => workFolder(join(home, 'work', 'up'), join(home, 'keys')), /holds your Ziggs key/);
});

test('what a killed standby left running is ended, and nothing else', async t => {
  const home = folder();
  const before = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = home;
  const idle = () => spawn(process.execPath, ['-e', 'setInterval(()=>{},1e3)'], { detached: true, stdio: 'ignore' });
  const [left, theirs, reused] = [idle(), idle(), idle()];
  t.after(() => {
    for (const child of [left, theirs, reused]) child.kill('SIGKILL');
    if (before === undefined) delete process.env.XDG_CONFIG_HOME; else process.env.XDG_CONFIG_HOME = before;
  });
  const place = join(home, 'ziggs', 'standby-running');
  const rewrite = async (child: { pid?: number }, change: object) => {
    await noteStart(child.pid!);
    const file = join(place, `${process.pid}-${child.pid}.json`);
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), ...change }));
  };
  await rewrite(left, { waiter: 99999999 });
  await rewrite(theirs, { waiter: process.ppid });
  await rewrite(reused, { waiter: 99999999, since: 'another time' });
  assert.equal(await endLeftovers(), 1);
  await until(() => left.signalCode === 'SIGKILL');
  assert.ok(alive(theirs.pid!) && alive(reused.pid!));
  assert.equal(await endLeftovers(), 0);
});

test('a real start is POSTed; turning the command off DELETEs; nothing is sent for a missing id', async () => {
  const calls: Array<{ method: string; url: string }> = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ method: String(init?.method), url: String(url) });
    return new Response(null, { status: 204 });
  }) as typeof fetch;
  try {
    await reportClosedStart({ operatorKey: 'k', agentId: 'a1' }, 'https://api.example', true);
    await reportClosedStart({ operatorKey: 'k', agentId: 'a1' }, 'https://api.example/', false);
    await reportClosedStart({ operatorKey: 'k', agentId: '' }, 'https://api.example', true);
    assert.deepEqual(calls, [
      { method: 'POST', url: 'https://api.example/agents/a1/closed-start' },
      { method: 'DELETE', url: 'https://api.example/agents/a1/closed-start' },
    ]);
  } finally {
    globalThis.fetch = original;
  }
});

test('the keeper starts standby again when it ends, answers while on, and stops it through its channel', async () => {
  const home = folder();
  const log = join(home, 'standby.log');
  const address = join(home, 'k.sock');
  const script = `console.log(${JSON.stringify(WAITING)}, process.pid); process.on('message', m => { if (m === 'stop') { console.log('asked to stop'); process.exit(0); } }); setInterval(() => {}, 1e3);`;
  const kept = keep({ program: [process.execPath, '-e', script], env: process.env, log, address, restartMs: 100, stopMs: 5_000 });
  const pids = () => [...readFileSync(log, 'utf8').matchAll(new RegExp(`${WAITING} (\\d+)`, 'g'))].map(m => Number(m[1]));
  await until(() => existsSync(log) && pids().length === 1);
  assert.equal(await askKeeper(address, 'ping', 2_000), 'on');
  assert.equal(await keep({ program: ['false'], env: process.env, log, address }), 'already on');
  process.kill(pids()[0]!, 'SIGKILL');
  await until(() => pids().length === 2);
  assert.match(readFileSync(log, 'utf8'), /standby ended \(SIGKILL\); starting it again/);
  assert.equal(await askKeeper(address, 'stop', 10_000), 'stopped');
  assert.equal(await kept, 'stopped');
  assert.match(readFileSync(log, 'utf8'), /asked to stop/);
  assert.ok(!alive(pids()[1]!));
  assert.equal(await askKeeper(address, 'ping', 500), undefined);
});

test('a keeper that does not stop in time is ended with everything it started', async () => {
  const home = folder();
  const log = join(home, 'standby.log');
  const address = join(home, 'k.sock');
  const script = `console.log(${JSON.stringify(WAITING)}, process.pid); process.on('message', () => {}); process.on('SIGTERM', () => {}); setInterval(() => {}, 1e3);`;
  const kept = keep({ program: [process.execPath, '-e', script], env: process.env, log, address, stopMs: 300 });
  await until(() => existsSync(log) && readFileSync(log, 'utf8').includes(WAITING));
  const pid = Number(readFileSync(log, 'utf8').match(new RegExp(`${WAITING} (\\d+)`))![1]);
  assert.equal(await askKeeper(address, 'stop', 10_000), 'stopped');
  await kept;
  assert.match(readFileSync(log, 'utf8'), /did not stop in time/);
  await until(() => !alive(pid));
});

test('on Windows a .cmd program gets each argument as one, and cmd.exe acts on none of them', () => {
  const plain = startLine('C:\\Tools\\claude.exe', ['a b'], 'win32');
  assert.deepEqual(plain, { command: 'C:\\Tools\\claude.exe', args: ['a b'], verbatim: false });
  const line = startLine('C:\\npm\\claude.cmd', ['-p', 'read it & del *', '{"autoMemoryEnabled":true}', '100%PATH%', 'end\\'], 'win32');
  assert.equal(line.verbatim, true);
  assert.deepEqual(line.args.slice(0, 3), ['/d', '/s', '/c']);
  assert.equal(line.args[3], '"C:\\npm\\claude.cmd ^^^"-p^^^" ^^^"read^^^ it^^^ ^^^&^^^ del^^^ ^^^*^^^" ^^^"{\\^^^"autoMemoryEnabled\\^^^":true}^^^" ^^^"100^^^%PATH^^^%^^^" ^^^"end\\\\^^^""');
  // Elsewhere nothing changes.
  assert.equal(startLine('/bin/claude.cmd', ['&'], 'darwin').command, '/bin/claude.cmd');
});

test('on Windows standby is a task that starts at login without a window, and its values travel in one word', async () => {
  const home = folder();
  const service = { label: 'com.ziggsai.standby.test', settings: join(home, 's.json'), log: join(home, 's.log'), item: join(home, 's.xml') };
  const calls: string[][] = [];
  let registered = false;
  let keeper: string | undefined;
  const manager = schtasks(async (program, args) => {
    calls.push([program, ...args]);
    if (args[0] === '/Query') return { ok: registered, output: '' };
    if (args[0] === '/Create') registered = true;
    if (args[0] === '/Run') { keeper = 'on'; writeFileSync(service.log, `${WAITING} me.`); }
    if (args[0] === '/Delete') registered = false;
    return { ok: true, output: '' };
  }, async (_, word) => { const was = keeper; if (word === 'stop') keeper = undefined; return was && (word === 'stop' ? 'stopped' : was); }, () => 'PC\\me & you');
  const env = { PATH: 'C:\\Program Files\\nodejs', ZIGGS_API_URL: 'http://lab' };
  const saved = { folder: home, canWrite: false, withMemory: false, entry: { name: 'A', command: 'a', args: ['{prompt}'], readOnly: ['-r'], clean: ['-c'] } };
  assert.equal((await turnOn({ service, manager, saved, program: ['C:\\Program Files\\nodejs\\node.exe', 'C:\\npm\\ziggs\\dist\\index.js', 'standby', 'keep'], env })).waiting, true);
  const raw = readFileSync(service.item);
  assert.deepEqual([...raw.subarray(0, 2)], [0xff, 0xfe]);
  const task = raw.toString('utf16le');
  assert.match(task, /<LogonTrigger>[\s\S]*<UserId>PC\\me &amp; you<\/UserId>/);
  assert.match(task, /<Command>conhost\.exe<\/Command>/);
  const args = task.match(/<Arguments>(.*)<\/Arguments>/)![1]!.replace(/&quot;/g, '"');
  assert.ok(args.startsWith('--headless "C:\\Program Files\\nodejs\\node.exe" C:\\npm\\ziggs\\dist\\index.js standby keep --env '));
  assert.deepEqual(unpackValues(args.split(' ').at(-1)!), env);
  assert.deepEqual(calls.map(call => call[1]), ['/Query', '/Create', '/Run']);
  calls.length = 0;
  assert.equal(await turnOff(service, manager), true);
  assert.equal(keeper, undefined);
  assert.deepEqual(calls.map(call => call[1]), ['/Query', '/Query', '/Delete']);
  assert.equal(existsSync(service.item), false);
});

test('a Windows argument is quoted only when it has to be, and backslashes stay', () => {
  assert.equal(windowsArgument('C:\\a\\b.js'), 'C:\\a\\b.js');
  assert.equal(windowsArgument('C:\\Program Files\\'), '"C:\\Program Files\\\\"');
  assert.equal(windowsArgument('say "hi"'), '"say \\"hi\\""');
  assert.deepEqual(unpackValues(packValues({ A: 'é "x" %y%' })), { A: 'é "x" %y%' });
});

test('when the server refuses the failure note, the assistant is not started again on that task', async () => {
  const lines: string[] = [];
  assert.equal(await recordedOrLogged(async () => { throw new Error('AGENT_STEP_LIMIT: no steps left'); }, 't1', 'Codex', line => lines.push(line)), false);
  assert.deepEqual(lines, ['t1 Codex is not started again: AGENT_STEP_LIMIT: no steps left']);
  assert.equal(await recordedOrLogged(async () => true, 't1', 'Codex', line => lines.push(line)), true);
});

test('on a Mac it says where to allow it, since macOS lists it as Node.js Foundation and can switch it off', async () => {
  const manager = launchd(async () => ({ ok: true, output: '' }), () => 501);
  assert.match(await manager.caveat!() ?? '', /Node\.js Foundation/);
  assert.match(manager.notRunning ?? '', /Allow in the Background.*ziggs standby on/);
});

test('a task waiting for a check its assistant arranged is not a failure to record', () => {
  const now = Date.parse('2026-12-24T00:00:00Z');
  assert.equal(waitsForCheck({ nextCheckAt: '2026-12-26T12:00:00Z' }, now), true);
  assert.equal(waitsForCheck({ nextCheckAt: '2026-12-23T12:00:00Z' }, now), false);
  assert.equal(waitsForCheck({ nextCheckAt: null }, now), false);
  assert.equal(waitsForCheck({}, now), false);
});
