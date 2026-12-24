import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { ReachSearchClient, reachSearchCapability } from '../src/index.js';
import type { CapabilityEnv } from '../src/capabilities/types.js';

function env(): CapabilityEnv {
  return {
    creds: { operatorKey: 'op', agentId: 'agent-1' },
    surface: 'mcp',
  };
}

function searchResponse(extra: Record<string, unknown> = {}) {
  return new Response(
    JSON.stringify({
      items: [
        {
          id: 'msg_match',
          kind: 'thread',
          title: 'Monday works for West Market',
          updated: '2026-12-22T12:00:00.000Z',
          readWith: { call: 'message_read', id: 'msg_match' },
          actions: [{ id: 'open', label: 'Open' }],
          body: 'the whole message must not leak',
        },
      ],
      tasks: [{ id: 'T1', kind: 'task', title: 'Order the chairs' }],
      files: [{ id: 'F1', kind: 'artifact', title: 'Opening plan.pdf', text: 'file body' }],
      how: 'meaning',
      ...extra,
    }),
    { status: 200 },
  );
}

describe('reach_search', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it('GETs /reach/search with the query', async () => {
    let calledUrl = '';
    mock.method(globalThis, 'fetch', async (url: string) => {
      calledUrl = String(url);
      return searchResponse();
    });
    const out = await new ReachSearchClient('op', 'agent-1').search('the prices we agreed', {
      limit: 10,
    });
    assert.match(calledUrl, /\/reach\/search\?/);
    assert.match(calledUrl, /q=the\+prices\+we\+agreed/);
    assert.match(calledUrl, /limit=10/);
    assert.equal(out.how, 'meaning');
    assert.deepEqual(out.items, [
      {
        id: 'msg_match',
        kind: 'thread',
        title: 'Monday works for West Market',
        updated: '2026-12-22T12:00:00.000Z',
        readWith: { call: 'message_read', id: 'msg_match' },
      },
    ]);
    assert.equal('actions' in (out.items[0] as object), false);
    assert.equal('body' in (out.items[0] as object), false);
    assert.deepEqual(out.tasks, [{ id: 'T1', kind: 'task', title: 'Order the chairs' }]);
    assert.deepEqual(out.files, [
      { id: 'F1', kind: 'artifact', title: 'Opening plan.pdf' },
    ]);
  });

  it('keeps artifact_find as the exact-words file search', () => {
    assert.equal(reachSearchCapability.names.mcp, 'ziggs_reach_search');
    assert.notEqual(reachSearchCapability.key, 'artifact_find');
  });

  it('the capability handler returns the same short hits', async () => {
    mock.method(globalThis, 'fetch', async () => searchResponse());
    const out = (await reachSearchCapability.handler({ q: '가격' }, env())) as {
      items: Array<{ id: string }>;
      how: string;
    };
    assert.equal(out.how, 'meaning');
    assert.equal(out.items[0]?.id, 'msg_match');
    assert.equal(
      (out.items[0] as { readWith?: { call: string } }).readWith?.call,
      'message_read',
    );
  });

  it('refuses a blank query without calling the server', async () => {
    let called = false;
    mock.method(globalThis, 'fetch', async () => {
      called = true;
      return searchResponse();
    });
    await assert.rejects(
      () => reachSearchCapability.handler({ q: '  ' }, env()),
      /q is required/,
    );
    assert.equal(called, false);
  });
});
