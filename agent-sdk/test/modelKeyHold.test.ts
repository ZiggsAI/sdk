/**
 * A refused model key stops the calls instead of being tried without end: one
 * trial at a time, further and further apart, and the work runs once one is answered.
 */
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  MODEL_HOLD_BASE_MS, MODEL_HOLD_MAX_MS, beginModelCall, isModelKeyHeld, modelCallAnswered,
  modelCallRefused, modelKeyHold, modelRefusalReason,
} from '../src/runtime/modelKeyHold.js';
import { ClaudeBrain } from '../src/brain/ClaudeBrain.js';
import { pollInboxOnce, runInboxLoop, type InboxLoopDeps } from '../src/platform/inboxLoop.js';
import { SeenMessages } from '../src/platform/SeenMessages.js';
import { ToolManager } from '../src/tools/ToolManager.js';
import type { EffectHandler } from '../src/types.js';

const LIMIT = 'Claude Code returned an error result: API Error: 400 You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.';
const KEY = 'key-under-test';

describe('modelRefusalReason', () => {
  it('tells a refused key from a failure that passes by itself', () => {
    assert.equal(modelRefusalReason(new Error(LIMIT)), 'usage_limit');
    assert.equal(modelRefusalReason(new Error('API Error: 400 Your credit balance is too low to access the Anthropic API.')), 'billing');
    assert.equal(modelRefusalReason(new Error('API Error: 401 authentication_error: invalid x-api-key')), 'key_rejected');
    for (const other of ['API Error: 429 rate_limit_error', 'API Error: 529 overloaded_error', 'fetch failed'])
      assert.equal(modelRefusalReason(new Error(other)), null, other);
    assert.equal(modelRefusalReason(null), null);
  });
});

describe('the hold on a refused key', () => {
  beforeEach(() => { mock.timers.enable({ apis: ['Date'], now: 1_000_000 }); });
  afterEach(() => { modelCallAnswered(KEY); mock.timers.reset(); });

  it('three days of refusals cost a bounded number of calls', () => {
    let calls = 0;
    const end = Date.now() + 72 * 3_600_000;
    while (Date.now() < end) {
      // Forty agents each try every 30 seconds.
      for (let agent = 0; agent < 40; agent++) {
        try { beginModelCall(KEY); } catch (err) { assert.ok(isModelKeyHeld(err)); continue; }
        calls++;
        modelCallRefused(KEY, new Error(LIMIT));
      }
      mock.timers.tick(30_000);
    }
    assert.ok(calls < 150, `${calls} calls`);
  });

  it('waits longer after each refused trial, up to the maximum, and an answer ends it', () => {
    const waits: number[] = [];
    for (let i = 0; i < 5; i++) {
      beginModelCall(KEY);
      const held = modelCallRefused(KEY, new Error(LIMIT))!;
      assert.equal(held.first, i === 0);
      waits.push(held.retryAt - Date.now());
      mock.timers.tick(waits[i]!);
    }
    assert.deepEqual(waits, [1, 2, 4, 6, 6].map(n => n * MODEL_HOLD_BASE_MS));
    assert.equal(waits[4], MODEL_HOLD_MAX_MS);
    beginModelCall(KEY);
    assert.throws(() => beginModelCall(KEY), isModelKeyHeld, 'one trial at a time');
    modelCallAnswered(KEY);
    assert.equal(modelKeyHold(KEY), null);
    beginModelCall(KEY);
  });

  it('calls already out when the hold began do not lengthen it, and other keys are untouched', () => {
    const first = modelCallRefused(KEY, new Error(LIMIT))!;
    const late = modelCallRefused(KEY, new Error(LIMIT))!;
    assert.equal(late.retryAt, first.retryAt);
    assert.equal(late.first, false);
    beginModelCall('another-key');
  });
});

const WORKFLOW = { id: 't', description: 't', initial: 'ready', states: { ready: { kind: 'parked' as const, transitions: [] } } };

describe('ClaudeBrain with a refused key', () => {
  afterEach(() => modelCallAnswered(KEY));
  const brainWith = (queryFn: unknown) => new ClaudeBrain({
    workflow: WORKFLOW, toolManager: new ToolManager([]), description: 'd', model: 'claude-sonnet-5-6',
    anthropicKey: KEY, operatorKey: 'ok', agentId: 'agent-1', queryFn: queryFn as never,
  });
  const tick = (brain: ClaudeBrain) => brain.tick({
    ctx: {}, state: 'ready', event: { type: 'message', senderId: 'u', text: 'hi' },
    identity: { sessionId: 's', laneKey: 'l' }, eff: (async () => ({})) as unknown as EffectHandler,
  } as never);

  it('does not call the model again while the key is held', async () => {
    const query = mock.fn(async function* () {
      yield { type: 'assistant', error: 'invalid_request', message: { content: [{ type: 'text', text: LIMIT }] } };
      yield { type: 'result', subtype: 'success', is_error: true, result: LIMIT };
    });
    const brain = brainWith(query);
    await assert.rejects(() => tick(brain), isModelKeyHeld);
    await assert.rejects(() => tick(brain), isModelKeyHeld);
    assert.equal(query.mock.callCount(), 1);
    assert.equal(modelKeyHold(KEY)?.reason, 'usage_limit');
  });
});

describe('the inbox while the key is held', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = realFetch; });
  const envelope = {
    deliveries: [], deliveriesCapped: false, ackTo: null, tasksAwaitingMe: [{ taskId: 't1', title: 'T', state: 'active', updatedAt: 'v1' }],
    truncatedTasks: 0, proposalsAwaitingMe: [], openRequestsAwaitingMe: [],
  };
  const serve = () => {
    const calls: Array<{ method: string; path: string; body?: string }> = [];
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      const { pathname } = new URL(String(url));
      calls.push({ method: init?.method ?? 'GET', path: pathname, ...(init?.body ? { body: String(init.body) } : {}) });
      return new Response(JSON.stringify(pathname === '/inbox' ? envelope : {}), { status: 200 });
    }) as typeof fetch;
    return calls;
  };
  const deps = (over: Partial<InboxLoopDeps>): InboxLoopDeps => ({
    creds: { operatorKey: 'ok', agentId: 'agent-1' }, ownAgentId: 'agent-1', baseUrl: 'http://backend.test',
    seen: new SeenMessages(), onMessage: async () => {}, onResourceEvent: async () => {}, ...over,
  });

  it('leaves the task pending without starting it or calling it a failure', async () => {
    serve();
    const onTask = mock.fn(async () => {});
    const pass = await pollInboxOnce(deps({
      onTask, modelHold: () => ({ reason: 'usage_limit', since: 0, retryAt: Date.now() + 60_000 }),
    }), 0);
    assert.equal(onTask.mock.callCount(), 0);
    assert.equal(pass.failures, 0);
    assert.equal(pass.deferred, 1);
  });

  it('tells the server, and does not read the same rows in a tight loop', async () => {
    const calls = serve();
    const retryAt = Date.now() + 60_000;
    const loop = runInboxLoop(deps({ onTask: async () => {}, modelHold: () => ({ reason: 'usage_limit', since: 0, retryAt }) }));
    await new Promise(resolve => setTimeout(resolve, 300));
    await loop.stop();
    assert.equal(calls.filter(c => c.path === '/inbox').length, 1);
    const told = calls.filter(c => c.path === '/inbox/host/hold');
    assert.equal(told.length, 1);
    assert.equal(told[0]!.method, 'PUT');
    assert.deepEqual(JSON.parse(told[0]!.body!), { reason: 'usage_limit', retryAt: new Date(retryAt).toISOString() });
  });
});
