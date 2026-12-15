import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getAgreementStatus } from '../src/http/AgreementClient.js';

const creds = { operatorKey: 'op', agentId: 'agent-a' };

describe('a proposal status read the server refuses', () => {
  afterEach(() => mock.restoreAll());

  it('fails with the reason when the refusal carries one', async () => {
    mock.method(
      globalThis,
      'fetch',
      async () =>
        new Response(
          JSON.stringify({
            error: 'You can read this agreement, but this run also answers user-b, who cannot.',
            code: 'RUN_AUDIENCE_CANNOT_READ',
          }),
          { status: 403 },
        ),
    );
    await assert.rejects(getAgreementStatus('deal_1', creds), /this run also answers user-b/);
  });

  it('fails when the server fails, not answering that the agreement is gone', async () => {
    mock.method(globalThis, 'fetch', async () => new Response('{"error":"boom"}', { status: 500 }));
    await assert.rejects(getAgreementStatus('deal_1', creds), (e: { status?: number }) => e.status === 500);
  });

  it('fails on a refusal that gives no reason', async () => {
    mock.method(globalThis, 'fetch', async () => new Response('{"error":"Forbidden"}', { status: 403 }));
    await assert.rejects(getAgreementStatus('deal_1', creds));
  });

  it('still answers nothing for an agreement that is not there', async () => {
    mock.method(globalThis, 'fetch', async () => new Response('{"error":"Agreement not found"}', { status: 404 }));
    assert.equal(await getAgreementStatus('deal_1', creds), null);
  });
});
