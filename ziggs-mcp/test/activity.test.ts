import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createZiggsOperations } from '../src/operations.js';
import type { ZiggsMcpConfig } from '../src/config.js';
import { answeringAttempts } from './support/attempts.js';

function operations(directory = false) {
  return createZiggsOperations({ operatorKey: 'test-key', agentId: 'agent' }, {
    directConnection: !directory, debugTools: false,
  } as ZiggsMcpConfig);
}

const stored = (body: any) => ({ artifactId: 'art-1', bucket: { bucketId: body.bucketId, placed: true } });

test('records scoped MCP calls with inputs and results in the selected run bucket', async t => {
  t.after(() => mock.restoreAll());
  const requests: Array<{ url: string; body: any; headers: Headers }> = [];
  mock.method(globalThis, 'fetch', answeringAttempts(async (url: unknown, init?: RequestInit) => {
    requests.push({ url: String(url), body: init?.body && JSON.parse(String(init.body)), headers: new Headers(init?.headers) });
    return new Response(JSON.stringify(String(url).endsWith('/artifacts') ? stored(requests.at(-1)!.body) : { messageId: 'msg-1', content: { text: 'The requested result' }, intent: 'fyi' }));
  }));
  const op = operations();
  t.after(() => op.close());
  const response = await op.call('ziggs_message_read', { messageId: 'msg-1', executionContextId: 'xec-1', activityBucketId: 'bucket-1' });
  assert.doesNotMatch(JSON.stringify(response), /Activity recording failed/);
  const traces = requests.filter(r => r.url.endsWith('/artifacts'));
  assert.equal(traces.length, 1);
  assert.equal(traces[0].headers.get('X-Ziggs-Execution'), 'xec-1');
  assert.equal(traces[0].body.visibility, 'agent-private');
  assert.equal(traces[0].body.contentType, 'operation');
  assert.match(traces[0].body.text, /^operation_completed:/);
  assert.match(traces[0].body.text, /ziggs_message_read/);
  assert.match(traces[0].body.text, /msg-1/);
  assert.match(traces[0].body.text, /The requested result/);
  assert.equal(traces[0].body.bucketId, 'bucket-1');
});

for (const directory of [false, true]) test(`reports progress and external tool activity (${directory ? 'directory' : 'direct'})`, async t => {
  t.after(() => mock.restoreAll());
  const bodies: any[] = [];
  mock.method(globalThis, 'fetch', answeringAttempts(async (_url: unknown, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify(stored(bodies.at(-1))));
  }));
  const op = operations(directory);
  t.after(() => op.close());
  const common = { executionContextId: 'xec-1', activityBucketId: 'bucket-1', eventId: 'step-1' };
  const progress = await op.call('ziggs_activity_report', { ...common, kind: 'progress', summary: 'Checking the requested files.' }) as any;
  const tool = await op.call('ziggs_activity_report', { ...common, eventId: 'step-2', kind: 'tool', tool: 'file_search', state: 'completed', summary: 'Found three files.' }) as any;
  assert.notEqual(progress.isError, true, JSON.stringify(progress));
  assert.notEqual(tool.isError, true, JSON.stringify(tool));
  assert.equal(bodies.length, 2, 'reporting must not record itself again');
  assert.equal(bodies[0].contentType, 'thought');
  assert.match(bodies[0].text, /Agent-reported progress: Checking/);
  assert.equal(bodies[0].visibility, 'agent-private');
  assert.match(bodies[1].text, /"source":"agent-reported"/);
  assert.match(bodies[1].text, /"tool":"file_search"/);
  assert.notEqual(bodies[0].idempotencyKey, bodies[1].idempotencyKey);
});

test('activity failure does not turn a completed action into a retryable failure', async t => {
  t.after(() => mock.restoreAll());
  mock.method(globalThis, 'fetch', answeringAttempts(async (url: unknown) => new Response(
    JSON.stringify(String(url).endsWith('/artifacts') ? { message: 'Unavailable' } : { messageId: 'msg-1', content: { text: 'The requested result' }, intent: 'fyi' }),
    { status: String(url).endsWith('/artifacts') ? 503 : 200 },
  )));
  const op = operations();
  t.after(() => op.close());
  const result = await op.call('ziggs_message_read', { messageId: 'msg-1', executionContextId: 'xec-1', activityBucketId: 'bucket-1' }) as any;
  assert.notEqual(result.isError, true);
  assert.match(JSON.stringify(result), /Activity recording failed/);
});

test('concurrent assignments retain their own execution, bucket and inputs', async t => {
  t.after(() => mock.restoreAll());
  const traces: Array<{ body: any; headers: Headers }> = [];
  let release!: () => void;
  const otherStarted = new Promise<void>(resolve => { release = resolve; });
  mock.method(globalThis, 'fetch', answeringAttempts(async (url: unknown, init?: RequestInit) => {
    if (String(url).endsWith('/artifacts')) {
      traces.push({ body: JSON.parse(String(init?.body)), headers: new Headers(init?.headers) });
      return Response.json(stored(traces.at(-1)!.body));
    }
    const id = String(url).split('/').at(-1);
    if (id === 'a') await otherStarted;
    else release();
    return Response.json({ messageId: id, content: { text: `Work ${id}` }, intent: 'fyi' });
  }));
  const op = operations();
  t.after(() => op.close());
  await Promise.all(['a', 'b'].map(id => op.call('ziggs_message_read', {
    messageId: id, executionContextId: `exec-${id}`, activityBucketId: `bucket-${id}`,
  })));
  assert.equal(traces.length, 2);
  for (const trace of traces) {
    const id = trace.body.bucketId.slice('bucket-'.length);
    assert.equal(trace.headers.get('X-Ziggs-Execution'), `exec-${id}`);
    assert.equal(JSON.parse(trace.body.text.slice('operation_completed:'.length)).args.messageId, id);
  }
});

test('report retries deduplicate per event phase and execution; a missing bucket still records assigned work', async t => {
  t.after(() => mock.restoreAll());
  const bodies: any[] = [];
  mock.method(globalThis, 'fetch', answeringAttempts(async (_url: unknown, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    return Response.json(stored(bodies.at(-1)));
  }));
  const op = operations();
  t.after(() => op.close());
  const args = { executionContextId: 'xec-1', activityBucketId: 'bucket-1', eventId: 'call-1', kind: 'tool', tool: 'search', summary: 'Searching', state: 'started' };
  await op.call('ziggs_activity_report', args);
  await op.call('ziggs_activity_report', args);
  await op.call('ziggs_activity_report', { ...args, state: 'completed' });
  await op.call('ziggs_activity_report', { ...args, executionContextId: 'xec-2', activityBucketId: 'bucket-2' });
  assert.equal(bodies[0].idempotencyKey, bodies[1].idempotencyKey);
  assert.notEqual(bodies[0].idempotencyKey, bodies[2].idempotencyKey);
  assert.notEqual(bodies[0].idempotencyKey, bodies[3].idempotencyKey);
  const withoutBucket = await op.call('ziggs_activity_report', { ...args, activityBucketId: undefined }) as any;
  assert.notEqual(withoutBucket.isError, true, JSON.stringify(withoutBucket));
  assert.equal(bodies.length, 5);
  assert.equal(bodies[4].bucketId, undefined);
});

test('records assigned work without a brain, failed calls, and bounds large results', async t => {
  t.after(() => mock.restoreAll());
  const bodies: any[] = [];
  mock.method(globalThis, 'fetch', answeringAttempts(async (url: unknown, init?: RequestInit) => {
    if (String(url).endsWith('/artifacts')) {
      bodies.push(JSON.parse(String(init?.body)));
      return Response.json(stored(bodies.at(-1)));
    }
    return Response.json({ message: '\\'.repeat(40000) }, { status: 403 });
  }));
  const op = operations();
  t.after(() => op.close());
  const assigned = await op.call('ziggs_message_read', { messageId: 'msg-1', executionContextId: 'xec-1' }) as any;
  assert.equal(assigned.isError, true);
  assert.equal(bodies.length, 1);
  assert.equal(bodies[0].bucketId, undefined);
  assert.match(bodies[0].text, /^operation_error:/);
  const failed = await op.call('ziggs_message_read', { messageId: 'msg-1', executionContextId: 'xec-1', activityBucketId: 'bucket-1' }) as any;
  assert.equal(failed.isError, true);
  assert.equal(bodies.length, 2);
  assert.equal(bodies[1].bucketId, 'bucket-1');
  assert.ok(bodies[1].text.length < 50000);
  assert.match(bodies[1].text, /truncated/);
});

test('does not record a call with no assignment', async t => {
  t.after(() => mock.restoreAll());
  const bodies: any[] = [];
  mock.method(globalThis, 'fetch', answeringAttempts(async (url: unknown, init?: RequestInit) => {
    if (String(url).endsWith('/artifacts')) {
      bodies.push(JSON.parse(String(init?.body)));
      return Response.json(stored(bodies.at(-1)));
    }
    return Response.json({ messageId: 'msg-1', content: { text: 'ok' }, intent: 'fyi' });
  }));
  const op = operations();
  t.after(() => op.close());
  await op.call('ziggs_message_read', { messageId: 'msg-1' });
  assert.equal(bodies.length, 0);
});
