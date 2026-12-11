import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  accessRequestCapability,
  contextDelegateCapability,
  findArtifactsCapability,
  nextCall,
} from '../src/index.js';
import { ACCESS_REQUEST_SCOPE_KINDS } from '@ziggs-ai/contracts';
import type { CapabilityEnv } from '../src/capabilities/types.js';

function env(surface: 'mcp' | 'sdk' = 'mcp'): CapabilityEnv {
  return {
    creds: { operatorKey: 'op', agentId: 'agent-1' },
    surface,
  };
}

describe('AX-06 access request receipts', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it('binds delegate to the existing HTTP path', () => {
    const delegate = nextCall(
      env('sdk'),
      'context_delegate',
      {
        parentGrantId: 'xgr_1',
        holderId: 'agt_peer',
        scopeKind: 'task',
        scopeId: 'task_1',
        temporal: 'from-start',
      },
      'narrow onward',
    );
    assert.equal(delegate.ready, true);
    assert.deepEqual(delegate.http, {
      method: 'POST',
      path: '/context/grants/xgr_1/delegate',
    });
  });

  it('sends Idempotency-Key on delegate and does not read as granted', async () => {
    let headers: Record<string, string> = {};
    mock.method(globalThis, 'fetch', async (_url: string, init?: RequestInit) => {
      headers = (init?.headers ?? {}) as Record<string, string>;
      return new Response(
        JSON.stringify({
          status: 'pending_approval',
          agreementId: 'agr_del',
          ownerId: 'user_other',
        }),
        { status: 200 },
      );
    });

    const out = (await contextDelegateCapability.handler(
      {
        parentGrantId: 'xgr_1',
        holderId: 'agt_peer',
        scopeKind: 'task',
        scopeId: 'task_1',
        temporal: 'from-start',
        idempotencyKey: 'del-1',
      },
      env('sdk'),
    )) as { status: string; state: string; outcome: string; recoverable: boolean };

    assert.equal(headers['Idempotency-Key'], 'del-1');
    assert.equal(out.status, 'pending_approval');
    assert.equal(out.state, 'requested');
    assert.equal(out.outcome, 'pending');
    assert.equal(out.recoverable, true);
  });

  it('never advertises issuing a root grant from a locked find row', async () => {
    mock.method(globalThis, 'fetch', async (url: string) => {
      if (String(url).includes('/context/discovery/available')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                type: 'address',
                label: 'Locked',
                scopeRef: { kind: 'address', id: 'chat_locked' },
                orgId: 'org_acme',
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          artifacts: [],
          latestSequence: null,
          truncated: [],
          coverage: {
            method: 'lexical',
            searchedFields: ['name'],
            arms: {},
            truncatedArms: [],
            completeness: 'complete',
            limitations: [],
            hasMore: false,
            nextCursor: null,
          },
        }),
        { status: 200 },
      );
    });

    const out = (await findArtifactsCapability.handler({ q: 'x' }, env())) as {
      notSearched: { items: { requestAccess: { tool: string; why: string } }[] };
    };
    const ask = out.notSearched.items[0]!.requestAccess;
    assert.equal(ask.tool, 'ziggs_access_explain');
    assert.match(ask.why, /never|does not request or widen/i);
  });

  it('takes scopeKind from ACCESS_REQUEST_SCOPE_KINDS, including connection and wallet', () => {
    assert.deepEqual(accessRequestCapability.params.scopeKind?.enum, [...ACCESS_REQUEST_SCOPE_KINDS]);
    assert.ok(ACCESS_REQUEST_SCOPE_KINDS.includes('connection'));
    assert.ok(ACCESS_REQUEST_SCOPE_KINDS.includes('wallet'));
  });

  it('posts connectionTools on a connection ask', async () => {
    let body: Record<string, unknown> = {};
    mock.method(globalThis, 'fetch', async (_url: string, init?: RequestInit) => {
      body = JSON.parse(String(init?.body));
      return new Response(
        JSON.stringify({
          status: 'pending_approval',
          agreementId: 'agr_conn',
          accessGranted: false,
          scope: { kind: 'connection', id: 'conn_1' },
        }),
        { status: 201 },
      );
    });
    const out = (await accessRequestCapability.handler(
      {
        scopeKind: 'connection',
        scopeId: 'conn_1',
        reason: 'List and read channels',
        connectionTools: ['channels.list', 'channels.read'],
        recipientId: 'psn_ido',
      },
      env('sdk'),
    )) as { accessGranted: boolean };
    assert.equal(body.scopeKind, 'connection');
    assert.deepEqual(body.connectionTools, ['channels.list', 'channels.read']);
    assert.equal(out.accessGranted, false);
  });

  it('sends a task-giving ask with no permission, and resumes by giving the task', async () => {
    let body: Record<string, unknown> = {};
    mock.method(globalThis, 'fetch', async (_url: string, init?: RequestInit) => {
      body = JSON.parse(String(init?.body));
      return new Response(
        JSON.stringify({
          status: 'pending_approval',
          agreementId: 'agr_work',
          accessGranted: false,
          scope: { kind: 'work', id: 'psn_neighbour' },
        }),
        { status: 201 },
      );
    });
    const out = (await accessRequestCapability.handler(
      { scopeKind: 'work', scopeId: 'psn_neighbour', reason: 'The crates need counting' },
      env('sdk'),
    )) as { resumeAfterApproval: { tool: string; args: Record<string, unknown> } };
    assert.equal(body.scopeKind, 'work');
    assert.equal('permission' in body, false);
    assert.equal('durationHours' in body, false);
    assert.deepEqual(out.resumeAfterApproval, { tool: 'task_create', args: { assigneeId: 'psn_neighbour' } });
  });

  it('posts spendingMaxAmount on a wallet ask, in hundredths of a point', async () => {
    let body: Record<string, unknown> = {};
    mock.method(globalThis, 'fetch', async (_url: string, init?: RequestInit) => {
      body = JSON.parse(String(init?.body));
      return new Response(
        JSON.stringify({
          status: 'pending_approval',
          agreementId: 'agr_wallet',
          accessGranted: false,
          scope: { kind: 'wallet', id: 'wal_1' },
        }),
        { status: 201 },
      );
    });
    await accessRequestCapability.handler(
      {
        scopeKind: 'wallet',
        scopeId: 'wal_1',
        reason: 'Spend on search',
        spendingMaxAmount: 500,
        recipientId: 'psn_ido',
      },
      env('sdk'),
    );
    assert.equal(body.scopeKind, 'wallet');
    assert.equal(body.spendingMaxAmount, 500);
    assert.equal('connectionTools' in body, false);
  });

  it('sends a scopeKind it does not special-case, so the server can refuse with its reason', async () => {
    let called = 0;
    mock.method(globalThis, 'fetch', async () => {
      called += 1;
      return new Response(
        JSON.stringify({ statusCode: 400, message: 'scopeKind is not taken' }),
        { status: 400 },
      );
    });
    await assert.rejects(
      accessRequestCapability.handler(
        { scopeKind: 'address', scopeId: 'old', reason: 'read' },
        env('sdk'),
      ),
      /scopeKind is not taken/,
    );
    assert.equal(called, 1);
  });
});
