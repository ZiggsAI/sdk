import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { runTaskLoop } from '../src/platform/taskLoop.js';
import { SeenMessages } from '../src/platform/SeenMessages.js';

const tick = (ms = 5) => new Promise(resolve => setTimeout(resolve, ms));
const until = async (what: () => boolean) => { for (let i = 0; i < 400 && !what(); i++) await tick(); assert.ok(what()); };
const task = (taskId: string, more = {}) => ({ taskId, title: taskId, state: 'active', ...more });
const end = (taskId: string) => ({ kind: 'task-state', resourceId: taskId, taskId, receiptId: `r-${taskId}`, eventId: `e-${taskId}`,
  assigneeId: 'me', action: { kind: 'task-outcome', id: taskId }, actionState: 'ready', ts: new Date().toISOString() });

function fixture(t: TestContext, more: Record<string, unknown> = {}) {
  const server = { tasks: [] as unknown[], deliveries: [] as unknown[], news: [] as unknown[], calls: [] as string[],
    settled: [] as unknown[], refuse: {} as Record<string, number>, changesStatus: 0, presence: [] as Array<string | null> };
  let cursor = 0;
  let wake = () => {};
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  t.mock.method(globalThis, 'fetch', async (input: string | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    server.calls.push(`${init.method ?? 'GET'} ${url.pathname}`);
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    if (url.pathname === '/inbox/changes') {
      if (server.changesStatus) { const status = server.changesStatus; server.changesStatus = 0; return json({ message: 'gone' }, status); }
      if (url.searchParams.get('wait') && !server.news.length) await new Promise<void>((resolve, reject) => {
        wake = resolve; setTimeout(resolve, Number(url.searchParams.get('wait')) * 1000).unref(); init.signal?.addEventListener('abort', () => reject(init.signal!.reason), { once: true });
      });
      return json({ asOf: '', cursor: `c${++cursor}`, expiresAt: '', hasMore: false, deliveries: server.news.splice(0) });
    }
    if (url.pathname === '/inbox/snapshot') server.presence.push(url.searchParams.get('presence'));
    if (url.pathname === '/inbox/snapshot') return json({ deliveries: server.deliveries, tasksAwaitingMe: server.tasks, proposalsAwaitingMe: [] });
    if (url.pathname === '/inbox/ack') {
      const status = server.refuse.ack; if (status) return json({ message: 'no' }, status);
      server.settled.push(body); return json({ ackedUpTo: null });
    }
    const id = body?.id ?? 'x';
    if (server.refuse[id]) return json({ message: 'Action is already running' }, server.refuse[id]);
    return json({ contextId: `x-${id}`, actorId: 'me', action: body });
  });
  const ran: string[] = [];
  const ended: string[] = [];
  const loop = runTaskLoop({
    creds: { operatorKey: 'k', agentId: 'me' }, ownAgentId: 'me', baseUrl: 'http://api', seen: new SeenMessages(), concurrency: 1,
    onMessage: async () => assert.fail('a message never wakes it'), onRequest: async () => assert.fail('a request never wakes it'),
    onTask: async item => { ran.push(item.taskId); }, onResourceEvent: async event => { ended.push(String(event.taskId)); }, ...more,
  } as never, { backoffMs: 5 });
  t.after(() => loop.stop());
  return { server, loop, ran, ended, arrive: (...news: unknown[]) => { server.news.push(...news); wake(); } };
}

test('it only looks: a message starts nothing, and the inbox is neither taken nor marked', async t => {
  const f = fixture(t);
  f.server.deliveries = [{ kind: 'message', resourceId: 'm1', receiptId: 'r1', assigneeId: 'me', action: { kind: 'message', id: 'm1' }, ts: '' }];
  f.arrive({ kind: 'message', resourceId: 'm1' });
  await until(() => f.server.calls.filter(call => call === 'GET /inbox/snapshot').length >= 2);
  assert.deepEqual([...new Set(f.server.calls)].sort(), ['GET /inbox/changes', 'GET /inbox/snapshot']);
  // Waiting is not the assistant being open: no look shows it open now.
  assert.deepEqual([...new Set(f.server.presence)], ['none']);
});

test('a task left open after its run waits for news about it', async t => {
  const f = fixture(t);
  f.server.tasks = [task('t1')];
  f.arrive({ taskId: 't1' });
  await until(() => f.ran.length === 1);
  f.arrive({ taskId: 'other' });
  await tick(40);
  assert.deepEqual(f.ran, ['t1']);
  f.arrive({ taskId: 't1' });
  await until(() => f.ran.length === 2);
});

test('one at a time: the second task starts when the first is done', async t => {
  let finish = () => {};
  const started: string[] = [];
  const f = fixture(t, { onTask: (item: { taskId: string }) => { started.push(item.taskId); return new Promise<void>(resolve => { finish = resolve; }); } });
  f.server.tasks = [task('t2'), task('t1')];
  f.arrive({ taskId: 't1' });
  await until(() => started.length === 1);
  await tick(30);
  assert.deepEqual(started, ['t1']);
  finish();
  await until(() => started.length === 2);
  finish();
});

test('the task that waited longest goes first; the server lists the newest first', async t => {
  const f = fixture(t);
  f.server.tasks = [task('new'), task('old')];
  f.arrive({ taskId: 'new' }, { taskId: 'old' });
  await until(() => f.ran.length === 2);
  assert.deepEqual(f.ran, ['old', 'new']);
});

test('a task another runner has is left to it, without trying again at once', async t => {
  const f = fixture(t);
  f.server.refuse.t1 = 409;
  f.server.tasks = [task('t1')];
  f.arrive({ taskId: 't1' });
  await tick(80);
  assert.deepEqual(f.ran, []);
  assert.equal(f.server.calls.filter(call => call.startsWith('POST')).length, 1);
});

test('a task that stays refused is left alone until there is news about it', async t => {
  const f = fixture(t);
  f.server.refuse.theirs = 403;
  f.server.tasks = [task('theirs')];
  f.arrive({ taskId: 'theirs' });
  const tries = () => f.server.calls.filter(call => call.startsWith('POST')).length;
  // A retry waits at least a second.
  for (let i = 0; i < 1500 && tries() < 4; i++) await tick();
  await tick(1500);
  assert.equal(tries(), 4);
  f.server.refuse = {};
  f.arrive({ taskId: 'theirs' });
  await until(() => f.ran.length === 1);
});

test('the end of a task it gave runs once and settles that one receipt, with no position', async t => {
  const f = fixture(t);
  f.server.deliveries = [end('t9')];
  f.server.refuse.ack = 500;
  f.arrive({ taskId: 't9' });
  await until(() => f.server.calls.filter(call => call === 'POST /inbox/ack').length >= 2);
  f.server.refuse = {};
  await until(() => f.server.settled.length === 1);
  // Still listed by the server: handled is handled.
  f.arrive({ taskId: 't9' });
  await tick(40);
  assert.deepEqual(f.ended, ['t9']);
  assert.deepEqual(f.server.settled, [{ handledDeliveryIds: ['r-t9'] }]);
});

test('a held task is not run, and runs again once the hold is gone', async t => {
  const checked: string[] = [];
  const f = fixture(t, { onTaskControlCheck: async (id: string) => { checked.push(id); } });
  f.server.tasks = [task('t1', { executionBlocked: { code: 'PAUSED' } })];
  f.arrive({ taskId: 't1' });
  await until(() => checked.length >= 1);
  assert.deepEqual(f.ran, []);
  f.server.tasks = [task('t1')];
  f.arrive({ taskId: 'x' });
  await until(() => f.ran.length === 1);
});

test('an expired place in the feed starts a new one', async t => {
  const f = fixture(t);
  await until(() => f.server.calls.includes('GET /inbox/snapshot'));
  f.server.changesStatus = 410;
  f.arrive({ taskId: 'x' });
  await until(() => f.server.changesStatus === 0);
  f.server.tasks = [task('t1')];
  f.arrive({ taskId: 't1' });
  await until(() => f.ran.length >= 1);
});
