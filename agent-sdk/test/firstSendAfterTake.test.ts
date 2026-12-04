import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { withWorkExecution, currentWorkExecution, type CapabilityDefinition, type WorkExecutionContext } from '@ziggs-ai/api-client';
import { toolFromCapability } from '../src/tools/capabilityAdapter.js';
import { forgetTaken, rememberTaken } from '../src/runtime/takenAgreements.js';

/**
 * The first message an agent sends under an agreement it just took runs in
 * that agreement's own execution. Any other send stays in the run it is in.
 */
const taskRun: WorkExecutionContext = {
  contextId: 'ctx-task', attemptId: 'att-task', actorId: 'agent-1', principalId: 'person',
  agreementId: 'agr-self', position: 'payer', addressId: 'lane', audienceRevision: 'r1',
} as WorkExecutionContext;

function sendProbe(seen: Array<string | undefined>): CapabilityDefinition {
  return {
    key: 'message_send', names: { sdk: 'message_send', mcp: 'ziggs_message_send' }, title: 'Send',
    descriptions: { sdk: 'send', mcp: 'send' }, annotation: 'destructive', needsAgentId: true, params: {},
    handler: () => { seen.push(currentWorkExecution()?.contextId); return Promise.resolve({ ok: true }); },
  };
}

const send = (agreementId: string) => ({ command: { operationId: 'op', content: { text: 'hi' }, intent: 'request', mandate: { agreementId } } });
const ctx = { operatorKey: 'key', agentId: 'agent-1' };

afterEach(() => { mock.restoreAll(); forgetTaken('agent-1', 'agr-new'); });

function fakeBackend(calls: string[]) {
  mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    const headers = init.headers as Record<string, string>;
    calls.push(`${path} ${headers['X-Ziggs-Execution'] ?? '-'}`);
    const body = JSON.parse(String(init.body ?? '{}')) as { operation?: string };
    if (path === '/execution/prepare')
      return Response.json({ ...taskRun, contextId: 'ctx-new', attemptId: undefined, agreementId: 'agr-new' });
    if (path === '/execution/attempt')
      return Response.json(body.operation === 'claim' ? { ...taskRun, contextId: 'ctx-new', attemptId: 'att-new', agreementId: 'agr-new' } : { ok: true });
    return new Response('not found', { status: 404 });
  });
}

describe('the first message after a take', () => {
  it('runs in the taken agreement\'s own execution, once', async () => {
    const calls: string[] = [];
    fakeBackend(calls);
    const seen: Array<string | undefined> = [];
    const tool = toolFromCapability(sendProbe(seen));
    rememberTaken('agent-1', 'agr-new');

    await withWorkExecution(taskRun, () => tool.handler(send('agr-new'), ctx));
    assert.deepEqual(seen, ['ctx-new']);
    // Admission is asked for outside the task run.
    assert.equal(calls[0], '/execution/prepare -');
    assert.ok(calls.some((c) => c.startsWith('/execution/attempt')));

    // The second send under it stays in the run it is called from.
    await withWorkExecution(taskRun, () => tool.handler(send('agr-new'), ctx));
    assert.deepEqual(seen, ['ctx-new', 'ctx-task']);
  });

  it('never crosses for an agreement the agent did not just take', async () => {
    const calls: string[] = [];
    fakeBackend(calls);
    const seen: Array<string | undefined> = [];
    const tool = toolFromCapability(sendProbe(seen));
    await withWorkExecution(taskRun, () => tool.handler(send('agr-other'), ctx));
    assert.deepEqual(seen, ['ctx-task']);
    assert.deepEqual(calls, []);
  });

  it('does not cross when no run is selected', async () => {
    const calls: string[] = [];
    fakeBackend(calls);
    const seen: Array<string | undefined> = [];
    const tool = toolFromCapability(sendProbe(seen));
    rememberTaken('agent-1', 'agr-new');
    await tool.handler(send('agr-new'), ctx);
    assert.deepEqual(seen, [undefined]);
    assert.deepEqual(calls, []);
  });
});
