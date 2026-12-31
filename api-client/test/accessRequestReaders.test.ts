import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { accessRequestCapability } from '../src/capabilities/context.js';
import type { CapabilityEnv } from '../src/capabilities/types.js';

const env: CapabilityEnv = {
  creds: { operatorKey: 'op', agentId: 'coord-agent' },
  surface: 'mcp',
};
const ask = {
  scopeKind: 'artifact',
  scopeId: 'art_budget',
  recipientId: 'ido',
  reason: 'Luke and Itay review the budget',
};

describe('access_request for named readers', () => {
  afterEach(() => mock.restoreAll());

  it('sends the readers and returns each one’s outcome with the pending card', async () => {
    let sent: Record<string, unknown> = {};
    mock.method(globalThis, 'fetch', async (_url: string, init?: RequestInit) => {
      sent = JSON.parse(String(init?.body));
      return new Response(
        JSON.stringify({
          status: 'pending_approval',
          agreementId: 'agr_1',
          accessGranted: false,
          readers: [
            { kind: 'agent', id: 'luke-agent', outcome: 'awaiting_approval' },
            { kind: 'user', id: 'itay', outcome: 'already_readable' },
          ],
          message: 'Sent to Ido. Ido approves it in this room.',
        }),
        { status: 201 },
      );
    });
    const out = (await accessRequestCapability.handler(
      {
        ...ask,
        holders: [
          { kind: 'agent', id: 'luke-agent' },
          { kind: 'user', id: ' itay ' },
        ],
      },
      env,
    )) as { outcome: string; readers: Array<{ outcome: string }>; appUrl: string };
    assert.deepEqual(sent.holders, [
      { kind: 'agent', id: 'luke-agent' },
      { kind: 'user', id: 'itay' },
    ]);
    assert.equal(out.outcome, 'pending');
    assert.deepEqual(
      out.readers.map((r) => r.outcome),
      ['awaiting_approval', 'already_readable'],
    );
    assert.match(out.appUrl, /agr_1/);
  });

  it('says nothing was asked when every reader already reads it', async () => {
    mock.method(globalThis, 'fetch', async () =>
      new Response(
        JSON.stringify({
          status: 'already_readable',
          agreementId: null,
          accessGranted: false,
          readers: [{ kind: 'agent', id: 'luke-agent', outcome: 'already_readable' }],
          message: 'Every reader you named can already read it. Nothing was asked.',
        }),
        { status: 201 },
      ),
    );
    const out = (await accessRequestCapability.handler(
      { ...ask, holders: [{ kind: 'agent', id: 'luke-agent' }] },
      env,
    )) as { outcome: string; appUrl?: string; note: string };
    assert.equal(out.outcome, 'already_readable');
    assert.equal(out.appUrl, undefined);
    assert.match(out.note, /Nothing was asked/);
  });

  it('asks an owner to share an agreement with readers the run answers', async () => {
    let sent: Record<string, unknown> = {};
    mock.method(globalThis, 'fetch', async (_url: string, init?: RequestInit) => {
      sent = JSON.parse(String(init?.body));
      return new Response(
        JSON.stringify({ status: 'pending_approval', agreementId: 'agr_2', accessGranted: false }),
        { status: 201 },
      );
    });
    await accessRequestCapability.handler(
      {
        ...ask,
        scopeKind: 'agreement',
        scopeId: 'deal_1',
        holders: [{ kind: 'user', id: 'teammate' }],
      },
      env,
    );
    assert.equal(sent['scopeKind'], 'agreement');
    assert.deepEqual(sent['holders'], [{ kind: 'user', id: 'teammate' }]);
  });

  it('refuses readers on a kind that takes none, or not to read, before any call', async () => {
    const fetched = mock.method(globalThis, 'fetch', async () => new Response('{}'));
    await assert.rejects(
      accessRequestCapability.handler(
        { ...ask, scopeKind: 'thread', holders: [{ kind: 'agent', id: 'a' }] },
        env,
      ),
      /one artifact, message, task or agreement/,
    );
    await assert.rejects(
      accessRequestCapability.handler(
        { ...ask, scopeKind: 'agreement', permission: 'work', holders: [{ kind: 'agent', id: 'a' }] },
        env,
      ),
      /to read/,
    );
    await assert.rejects(
      accessRequestCapability.handler(
        { ...ask, holders: [{ kind: 'agent', id: 'a' }, { kind: 'agent', id: 'a' }] },
        env,
      ),
      /twice/,
    );
    await assert.rejects(
      accessRequestCapability.handler({ ...ask, holders: [{ kind: 'robot', id: 'a' }] }, env),
      /kind/,
    );
    await assert.rejects(accessRequestCapability.handler({ ...ask, holders: [] }, env), /1 to 20/);
    assert.equal(fetched.mock.callCount(), 0);
  });
});

describe('access_request for a send grant (contact)', () => {
  afterEach(() => mock.restoreAll());

  it('asks to send to one destination with no permission, and resumes by sending', async () => {
    let sent: Record<string, unknown> = {};
    mock.method(globalThis, 'fetch', async (_url: string, init?: RequestInit) => {
      sent = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ status: 'pending_approval', agreementId: 'agr_c', accessGranted: false }), { status: 201 });
    });
    const out = (await accessRequestCapability.handler(
      { scopeKind: 'contact', scopeId: 'agent-b', recipientId: 'bea', reason: 'Send a weekly status' },
      env,
    )) as {
      outcome: string;
      resumeAfterApproval: {
        tool: string;
        args: { command: { audience: { principalIds: string[] } } };
      };
    };
    assert.equal(sent.scopeKind, 'contact');
    assert.equal(sent.scopeId, 'agent-b');
    assert.equal('permission' in sent, false);
    assert.equal(out.outcome, 'pending');
    // After a send grant is approved, send to that destination.
    assert.equal(out.resumeAfterApproval.tool, 'ziggs_message_send');
    assert.deepEqual(
      out.resumeAfterApproval.args.command.audience.principalIds,
      ['agent-b'],
    );
  });

  it('leaves a named permission on a contact request for the server to answer, and refuses more than one holder', async () => {
    let sent: Record<string, unknown> = {};
    mock.method(globalThis, 'fetch', async (_url: string, init?: RequestInit) => {
      sent = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ error: 'A send grant has one permission, sending; omit permission' }), { status: 400 });
    });
    await assert.rejects(
      accessRequestCapability.handler({ scopeKind: 'contact', scopeId: 'agent-b', reason: 'x', permission: 'work' }, env),
      /omit permission/,
    );
    assert.equal(sent.permission, 'work');
    await assert.rejects(
      accessRequestCapability.handler({ scopeKind: 'contact', scopeId: 'agent-b', reason: 'x', holders: [{ kind: 'agent', id: 'a' }, { kind: 'agent', id: 'b' }] }, env),
      /one holder/,
    );
  });
});

describe('access_request to work one task', () => {
  afterEach(() => mock.restoreAll());

  it('sends no duration: a hand-over does not time out', async () => {
    let sent: Record<string, unknown> = {};
    mock.method(globalThis, 'fetch', async (_url: string, init?: RequestInit) => {
      sent = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ status: 'pending_approval', agreementId: 'agr_t', accessGranted: false }), { status: 201 });
    });
    await accessRequestCapability.handler({ scopeKind: 'task', scopeId: 'TASK1', permission: 'work', reason: 'Finish it', recipientId: 'ido' }, env);
    assert.equal(sent.permission, 'work');
    assert.equal('durationHours' in sent, false);
  });
});
