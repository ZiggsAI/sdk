/**
 * ZIG-2661 — inbox-assigned work must pass activityBucketId so MCP calls become
 * mcp-observed rows (see activity.test.ts for the recording contract).
 */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { buildReadPlan } from '../src/inboxToolResult.js';
import { createZiggsOperations } from '../src/operations.js';
import type { ZiggsMcpConfig } from '../src/config.js';
import { answeringAttempts } from './support/attempts.js';

function operations() {
  return createZiggsOperations(
    { operatorKey: 'test-key', agentId: 'agent-self' },
    { directConnection: true, debugTools: false } as ZiggsMcpConfig,
  );
}

const stored = (body: { bucketId?: string }) => ({
  artifactId: 'art-1',
  bucket: { bucketId: body.bucketId, placed: true },
});

function delivery(
  over: Partial<{
    resourceId: string;
    addressId: string | null;
  }> = {},
) {
  return {
    kind: 'message',
    receiptId: over.resourceId ?? 'msg-1',
    resourceId: over.resourceId ?? 'msg-1',
    addressId: 'chat-1',
    agreementId: null,
    taskId: null,
    actorId: 'agent-x',
    assigneeId: 'agent-self',
    ts: '2026-06-17T01:00:00.000Z',
    ...over,
  };
}

test('inbox readPlan bucket args produce mcp-observed activity on the scoped tool call', async (t) => {
  t.after(() => mock.restoreAll());
  const plan = buildReadPlan(
    {
      deliveries: [
        {
          ...delivery({ resourceId: 'message' }),
          bucket: { bucketId: 'working-bucket', revision: 2 },
          executionContext: { contextId: 'ctx-assigned' },
        },
      ],
      chats: [],
      tasksAwaitingMe: [],
      proposalsAwaitingMe: [],
      connectionRequestsAwaitingMe: [],
      ackTo: null,
    } as never,
    new Map(),
    { agentId: 'agent-self' },
  );
  const first = plan.plan.find((c) => c.tool === 'ziggs_message_read');
  assert.ok(first, 'readPlan includes scoped message read');
  assert.equal(first!.args.executionContextId, 'ctx-assigned');
  assert.equal(first!.args.activityBucketId, 'working-bucket');

  const traces: Array<{ body: Record<string, unknown>; headers: Headers }> = [];
  mock.method(globalThis, 'fetch', answeringAttempts(async (url: unknown, init?: RequestInit) => {
    const path = String(url);
    if (path.endsWith('/artifacts')) {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      traces.push({ body, headers: new Headers(init?.headers) });
      return Response.json(stored(body as { bucketId?: string }));
    }
    return Response.json({
      messageId: 'msg-1',
      content: { text: 'Hello' },
      intent: 'fyi',
    });
  }));

  const op = operations();
  t.after(() => op.close());
  await op.call('ziggs_message_read', first!.args as Record<string, unknown>);

  assert.equal(traces.length, 1, 'one mcp-observed artifact per scoped call (activity.test.ts)');
  assert.match(String(traces[0].body.text), /"source":"mcp-observed"/);
  assert.match(String(traces[0].body.text), /ziggs_message_read/);
  assert.equal(traces[0].body.bucketId, 'working-bucket');
  assert.equal(traces[0].headers.get('X-Ziggs-Execution'), 'ctx-assigned');
});

test('inbox assigned work without a brain still records mcp-observed activity', async (t) => {
  t.after(() => mock.restoreAll());
  const plan = buildReadPlan(
    {
      deliveries: [
        {
          ...delivery({ resourceId: 'message' }),
          executionContext: { contextId: 'ctx-assigned' },
        },
      ],
      chats: [],
      tasksAwaitingMe: [],
      proposalsAwaitingMe: [],
      connectionRequestsAwaitingMe: [],
      ackTo: null,
    } as never,
    new Map(),
    { agentId: 'agent-self' },
  );
  const first = plan.plan.find((c) => c.tool === 'ziggs_message_read');
  assert.ok(first, 'readPlan includes scoped message read');
  assert.equal(first!.args.executionContextId, 'ctx-assigned');
  assert.equal(first!.args.activityBucketId, undefined);

  const traces: Array<{ body: Record<string, unknown> }> = [];
  mock.method(globalThis, 'fetch', answeringAttempts(async (url: unknown, init?: RequestInit) => {
    const path = String(url);
    if (path.endsWith('/artifacts')) {
      traces.push({ body: JSON.parse(String(init?.body)) as Record<string, unknown> });
      return Response.json(stored(traces.at(-1)!.body as { bucketId?: string }));
    }
    return Response.json({
      messageId: 'msg-1',
      content: { text: 'Hello' },
      intent: 'fyi',
    });
  }));

  const op = operations();
  t.after(() => op.close());
  await op.call('ziggs_message_read', first!.args as Record<string, unknown>);

  assert.equal(traces.length, 1);
  assert.match(String(traces[0].body.text), /"source":"mcp-observed"/);
  assert.equal(traces[0].body.bucketId, undefined);
});