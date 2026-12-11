import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { interestCapability, interestToMake } from '../src/capabilities/interests.js';
import { configureApiClient } from '../src/config.js';

configureApiClient({ httpUrl: 'http://interests.test' });
afterEach(() => mock.restoreAll());

const env = { creds: { operatorKey: 'test', agentId: 'agent-1' }, surface: 'mcp' as const, webUrl: 'http://localhost:1234' };

test('make sends one topic or one thing, with what it is for', async () => {
  const calls: Array<{ url: string; method: string; body: unknown }> = [];
  mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), method: String(init.method), body: init.body ? JSON.parse(String(init.body)) : undefined });
    return Response.json({ interest: { interestId: 'int_1', status: 'open' } }, { status: 201 });
  });
  await interestCapability.handler({ action: 'make', topic: ' flour suppliers ', forKind: 'task', forId: 'tsk_1' }, env);
  await interestCapability.handler({ action: 'make', thingKind: 'thread', thingId: 'msg_1', since: '2026-12-11T00:00:00Z' }, env);
  assert.deepEqual(calls.map((c) => [c.method, new URL(c.url).pathname, c.body]), [
    ['POST', '/interests', { topic: 'flour suppliers', madeFor: { kind: 'task', id: 'tsk_1' } }],
    ['POST', '/interests', { thing: { kind: 'thread', id: 'msg_1' }, since: '2026-12-11T00:00:00Z' }],
  ]);
});

test('make refuses both, neither, an unknown kind, or a half-named purpose before sending', () => {
  assert.throws(() => interestToMake({}), /one thing/);
  assert.throws(() => interestToMake({ topic: 'x', thingKind: 'task', thingId: 't' }), /not both/);
  assert.throws(() => interestToMake({ thingKind: 'wallet', thingId: 'w' }), /thread, task, artifact, agreement/);
  assert.throws(() => interestToMake({ topic: 'x', forKind: 'task' }), /go together/);
});

test('list and stop use their routes', async () => {
  const urls: string[] = [];
  mock.method(globalThis, 'fetch', async (url: string) => {
    urls.push(String(url));
    return Response.json({ interests: [], interest: { interestId: 'int_1', status: 'stopped' } });
  });
  await interestCapability.handler({ action: 'list', status: 'open' }, env);
  await interestCapability.handler({ action: 'stop', interestId: 'int_1' }, env);
  assert.deepEqual(urls.map((u) => new URL(u).pathname + new URL(u).search), ['/interests?status=open', '/interests/int_1/stop']);
  await assert.rejects(() => interestCapability.handler({ action: 'stop' }, env) as Promise<unknown>, /interestId/);
});
