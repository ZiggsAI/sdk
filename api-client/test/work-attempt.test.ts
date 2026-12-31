import { afterEach, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { withWorkAttempt } from '../src/http/ExecutionContextClient.js';
import { buildOperatorHeaders, withWorkExecution, withWorkExecutionId } from '../src/http/operatorHeaders.js';

afterEach(() => { mock.restoreAll(); mock.timers.reset(); });

/** A server that gives out one attempt per work at a time. */
function server(options: { refuse?: number; action?: boolean; failFinish?: boolean } = {}) {
  const calls: Array<{ op: string; work?: string; attempt?: string }> = [];
  const live = new Map<string, string>();
  let count = 0;
  mock.method(globalThis, 'fetch', async (url: unknown, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    const work = headers.get('X-Ziggs-Execution') ?? undefined;
    if (String(url).endsWith('/execution/context')) {
      calls.push({ op: 'context', work });
      return Response.json({ contextId: work, ...(options.action === false ? {} : { action: { kind: 'task', id: 't' } }) });
    }
    const body = JSON.parse(String(init?.body)) as { operation: string; contextId?: string; attemptId?: string };
    calls.push({ op: body.operation, work: work ?? body.contextId, attempt: headers.get('X-Ziggs-Attempt') ?? body.attemptId });
    if (body.operation === 'claim') {
      if (options.refuse) return Response.json({ message: 'refused' }, { status: options.refuse });
      if (live.has(work!)) return Response.json({ message: 'Action is already running' }, { status: 409 });
      live.set(work!, `attempt-${++count}`);
      return Response.json({ contextId: work, actorId: 'agent', attemptId: live.get(work!) });
    }
    if (body.operation === 'finish') {
      if (options.failFinish) return Response.json({ message: 'gone' }, { status: 403 });
      live.delete(body.contextId!);
    }
    return Response.json({ ok: true });
  });
  return calls;
}
const sent = () => { const h = buildOperatorHeaders('key', 'agent'); return [h['X-Ziggs-Execution'], h['X-Ziggs-Attempt']]; };
const attempt = <T>(work: string, run: () => Promise<T>) => withWorkAttempt(work, 'key', 'agent', run, 'http://test');

it('takes an attempt for the selected work, sends it, and gives it back', async () => {
  const calls = server();
  assert.deepEqual(await attempt('a', async () => sent()), ['a', 'attempt-1']);
  assert.deepEqual(calls.map(c => c.op), ['claim', 'finish']);
  assert.deepEqual(sent(), [undefined, undefined]);
});

it('keeps an attempt already held for that work, and never lends it to other work', async () => {
  const calls = server();
  await withWorkExecution({ contextId: 'a', attemptId: 'held' } as never, async () => {
    assert.deepEqual(await attempt('a', async () => sent()), ['a', 'held']);
    assert.equal(calls.length, 0);
    assert.deepEqual(await attempt('b', async () => sent()), ['b', 'attempt-1']);
    assert.deepEqual(await withWorkExecutionId('b', async () => sent()), ['b', undefined]);
    assert.deepEqual(await withWorkExecutionId('a', async () => sent()), ['a', 'held']);
  });
  assert.equal(calls.some(c => c.work === 'b' && c.attempt === 'held'), false);
});

it('calls for the same work at once share one attempt; the next one takes a new one', async () => {
  const calls = server();
  const both = await Promise.all([attempt('a', async () => sent()), attempt('a', async () => { await new Promise(r => setTimeout(r, 5)); return sent(); }), attempt('b', async () => sent())]);
  assert.deepEqual(both, [['a', 'attempt-1'], ['a', 'attempt-1'], ['b', 'attempt-2']]);
  assert.deepEqual(await attempt('a', async () => sent()), ['a', 'attempt-3']);
  assert.deepEqual(['claim', 'finish'].map(op => calls.filter(c => c.op === op).length), [3, 3]);
});

it('a refused claim stops the call before it runs, and is not tried again', async () => {
  const calls = server({ refuse: 403 });
  let ran = false;
  await assert.rejects(attempt('a', async () => { ran = true; }), { status: 403 });
  assert.equal(ran, false);
  assert.deepEqual(calls.map(c => c.op), ['claim', 'context']);
});

it('work without an action of its own goes as it did, with no attempt', async () => {
  const calls = server({ refuse: 403, action: false });
  assert.deepEqual(await attempt('a', async () => sent()), ['a', undefined]);
  assert.deepEqual(calls.map(c => c.op), ['claim', 'context']);
});

it('renews while the call runs, and stops when it ends', async () => {
  mock.timers.enable({ apis: ['setInterval'] });
  const calls = server();
  await attempt('a', async () => { mock.timers.tick(45_000); });
  mock.timers.tick(60_000);
  assert.deepEqual(calls.filter(c => c.op === 'renew').map(c => c.attempt), ['attempt-1', 'attempt-1']);
});

it('ZIG-2853: a renew refusal during runWorkExecution does not cancel the wake result', async () => {
  const { runWorkExecution } = await import('../src/http/ExecutionContextClient.js');
  mock.timers.enable({ apis: ['setInterval'] });
  let renews = 0;
  mock.method(globalThis, 'fetch', async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { operation?: string };
    if (body.operation === 'claim') return Response.json({ contextId: 'a', actorId: 'agent', attemptId: 'attempt-1' });
    if (body.operation === 'renew') {
      renews++;
      return Response.json({ message: 'Task is no longer assigned executable work' }, { status: 403 });
    }
    return Response.json({ ok: true });
  });
  const result = await runWorkExecution(
    { contextId: 'a', actorId: 'agent' } as never,
    'key',
    async () => {
      mock.timers.tick(25_000);
      return 'closing-send-ok';
    },
    'http://test',
  );
  assert.equal(result, 'closing-send-ok');
  assert.ok(renews >= 1);
});

it('an answer stands when the attempt cannot be given back, and so does a failure of the call', async () => {
  server({ failFinish: true });
  assert.equal(await attempt('a', async () => 'saved'), 'saved');
  await assert.rejects(attempt('b', async () => { throw new Error('the app said no'); }), /the app said no/);
});
