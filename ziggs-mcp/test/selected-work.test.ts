/** What a tool call carries when its caller selects work, and when it does not. */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createZiggsMcpServer } from '../src/server.js';
import { setConnectionExecution } from '../src/strictParams.js';
import { catalogEntry } from '../src/toolCatalog.js';
import type { ZiggsMcpConfig } from '../src/config.js';

function connection(t: { after(fn: () => unknown): void }, run?: { contextId: string; attemptId: string }, claim = 200) {
  const requests: Array<{ path: string; work: string | null; attempt: string | null; body: any }> = [];
  let count = 0;
  mock.method(globalThis, 'fetch', async (url: unknown, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const path = new URL(String(url)).pathname;
    requests.push({ path, work: headers.get('X-Ziggs-Execution'), attempt: headers.get('X-Ziggs-Attempt'), body });
    if (path === '/execution/attempt' && body.operation === 'claim') {
      return claim === 200 ? Response.json({ contextId: headers.get('X-Ziggs-Execution'), attemptId: `secret-${++count}` }) : Response.json({ message: 'no' }, { status: claim });
    }
    if (path === '/execution/context') return Response.json({ contextId: headers.get('X-Ziggs-Execution'), action: { kind: 'task', id: 't' } });
    return Response.json({ taskId: 'task-1', messageId: 'msg-1', content: { text: 'x' }, artifactId: 'art-1', task: { taskId: 'task-1' } });
  });
  const server = createZiggsMcpServer({ operatorKey: 'key', agentId: 'agent' }, { directConnection: true, debugTools: false } as ZiggsMcpConfig);
  if (run) setConnectionExecution(server, run as never);
  t.after(async () => { mock.restoreAll(); await server.close(); });
  const call = async (name: string, args: Record<string, unknown>) => await catalogEntry(server, name)!.call(args) as { isError?: boolean };
  return { requests, call, writes: () => requests.filter(r => /^\/tasks/.test(r.path) && r.body) };
}
const plan = { taskId: 'task-1', steps: [{ description: 'one' }] };

test('a change for selected work carries an attempt taken for it; the next call without an id carries nothing', async t => {
  const { call, requests, writes } = connection(t);
  const answer = await call('ziggs_task_replace_plan', { ...plan, executionContextId: 'xec-a' });
  await call('ziggs_task_replace_plan', plan);
  assert.deepEqual(writes().map(r => [r.work, r.attempt]), [['xec-a', 'secret-1'], [null, null]]);
  const step = requests.find(r => r.path === '/artifacts')!;
  assert.equal(step.attempt, 'secret-1');
  assert.doesNotMatch(JSON.stringify([answer, step.body]), /secret-/);
});

test('a read takes no attempt; only its activity record does', async t => {
  const { call, requests } = connection(t);
  await call('ziggs_message_read', { messageId: 'msg-1', executionContextId: 'xec-a' });
  assert.equal(requests[0]!.attempt, null);
  assert.equal(requests.find(r => r.path === '/artifacts')!.attempt, 'secret-1');
});

for (const [status, words] of [[409, /was not sent and nothing changed/], [403, /no/]] as const) {
  test(`a refused attempt (${status}) sends no change and says so`, async t => {
    const { call, writes } = connection(t, undefined, status);
    const answer = await call('ziggs_task_replace_plan', { ...plan, executionContextId: 'xec-a' });
    assert.equal(answer.isError, true);
    assert.match(JSON.stringify(answer), words);
    assert.equal(writes().length, 0);
  });
}

test('a connection started for a run keeps its attempt on every later call, and only for that run', async t => {
  const { call, requests, writes } = connection(t, { contextId: 'xec-run', attemptId: 'held' });
  await call('ziggs_task_replace_plan', plan);
  await call('ziggs_task_replace_plan', { ...plan, executionContextId: 'xec-run' });
  assert.equal(requests.some(r => r.path === '/execution/attempt'), false);
  await call('ziggs_task_replace_plan', { ...plan, executionContextId: 'xec-other' });
  assert.deepEqual(writes().map(r => [r.work, r.attempt]), [['xec-run', 'held'], ['xec-run', 'held'], ['xec-other', 'secret-1']]);
});
