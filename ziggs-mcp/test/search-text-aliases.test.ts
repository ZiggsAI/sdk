import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createZiggsOperations } from '../src/operations.js';
import type { ZiggsMcpConfig } from '../src/config.js';

function operations() {
  return createZiggsOperations(
    {
      operatorKey: 'test-key',
      agentId: 'agent',
      clientSessionId: 'codex-1',
      instanceId: 'cli:codex-1',
      app: 'Codex',
      workspaceIds: 'org-a',
    },
    {
      ZIGGS_OPERATOR_KEY: 'test-key',
      resolvedAgentId: 'agent',
      directConnection: true,
      debugTools: false,
    } as ZiggsMcpConfig,
  );
}

test('search tools accept q, query, and name the same way', async (t) => {
  t.after(() => mock.restoreAll());
  const urls: string[] = [];
  mock.method(globalThis, 'fetch', async (url: unknown) => {
    const href = String(url);
    urls.push(href);
    if (href.includes('/agents/search')) {
      return new Response(
        JSON.stringify({
          success: true,
          agents: [],
          people: [{ userId: 'ana', displayName: 'Ana' }],
        }),
      );
    }
    if (href.includes('/reach/search')) {
      return new Response(JSON.stringify({ how: 'words', items: [], tasks: [], files: [] }));
    }
    if (href.includes('/artifacts/find')) {
      return new Response(JSON.stringify({ artifacts: [], coverage: {} }));
    }
    return new Response(JSON.stringify({ success: true, agents: [], people: [] }));
  });
  const op = operations();
  t.after(() => op.close());

  for (const [name, args] of [
    ['ziggs_agent_search', { query: 'newsletter' }],
    ['ziggs_agent_search', { q: 'newsletter' }],
    ['ziggs_people', { name: 'Ana' }],
    ['ziggs_people', { q: 'Ana' }],
    ['ziggs_people', { query: 'Ana' }],
    ['ziggs_reach_search', { query: 'plan' }],
    ['ziggs_reach_search', { q: 'plan' }],
    ['ziggs_artifact_find', { query: 'brief' }],
    ['ziggs_artifact_find', { q: 'brief' }],
  ] as const) {
    const result = (await op.call(name, args)) as { isError?: boolean };
    assert.notEqual(
      result.isError,
      true,
      `${name} ${JSON.stringify(args)} → ${JSON.stringify(result)}`,
    );
  }
  assert.ok(urls.some((u) => u.includes('q=newsletter')));
  assert.ok(urls.some((u) => u.includes('q=Ana')));
  assert.ok(urls.some((u) => u.includes('/reach/search') && u.includes('q=plan')));
  assert.ok(urls.some((u) => u.includes('/artifacts/find') && u.includes('q=brief')));
});

test('malformed message_send and search refusals show a minimal valid example', async (t) => {
  t.after(() => mock.restoreAll());
  mock.method(globalThis, 'fetch', async () => {
    throw new Error('unexpected network');
  });
  const op = operations();
  t.after(() => op.close());

  await assert.rejects(
    op.call('ziggs_message_send', {}),
    /Example:.*"command".*"operationId".*"content".*"audience".*"deliveries".*"intent"/,
  );
  await assert.rejects(
    op.call('ziggs_agent_search', {}),
    /Example:.*"q":"meeting notes"/,
  );
  await assert.rejects(
    op.call('ziggs_people', { typo: true }),
    /Example:.*"q":"meeting notes"/,
  );
});

test('a corrected message_send posts only to the named recipient', async (t) => {
  t.after(() => mock.restoreAll());
  const bodies: unknown[] = [];
  mock.method(globalThis, 'fetch', async (_url: unknown, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    return new Response(
      JSON.stringify({
        outcome: 'created',
        message: { messageId: 'm1', content: { text: 'Hello' }, recipients: ['person-only'], intent: 'fyi' },
      }),
    );
  });
  const op = operations();
  t.after(() => op.close());

  await assert.rejects(op.call('ziggs_message_send', {}), /Example:/);
  const result = (await op.call('ziggs_message_send', {
    command: {
      operationId: 'send-1',
      content: { text: 'Hello' },
      audience: { kind: 'explicit', principalIds: ['person-only'] },
      deliveries: { kind: 'explicit', principalIds: ['person-only'] },
      intent: 'fyi',
    },
  })) as { isError?: boolean };
  assert.notEqual(result.isError, true, JSON.stringify(result));
  assert.equal(bodies.length, 1);
  assert.deepEqual(bodies[0], {
    operationId: 'send-1',
    content: { text: 'Hello' },
    audience: { kind: 'explicit', principalIds: ['person-only'] },
    deliveries: { kind: 'explicit', principalIds: ['person-only'] },
    intent: 'fyi',
  });
});
