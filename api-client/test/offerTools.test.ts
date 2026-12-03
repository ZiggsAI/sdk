import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  offerGiveCapability,
  offerMakeCapability,
  requestPostCapability,
} from '../src/capabilities/agreementVerbs.js';
import { configureApiClient } from '../src/config.js';

configureApiClient({ httpUrl: 'http://offers.test' });
afterEach(() => mock.restoreAll());

const env = (surface: 'sdk' | 'mcp') => ({
  creds: { operatorKey: 'test', agentId: 'owner-agent' },
  surface,
  webUrl: 'http://localhost:1234',
  baseUrl: 'http://offers.test',
});

/** Every write the handler sends, with its path. */
function recordWrites(answer: Record<string, unknown> = { agreement: { agreementId: 'offer-1' } }) {
  const writes: Array<{ url: string; method: string; body: Record<string, unknown> | null }> = [];
  mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    writes.push({
      url: String(url),
      method: init?.method ?? 'GET',
      body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null,
    });
    return Response.json(answer);
  });
  return writes;
}

for (const surface of ['sdk', 'mcp'] as const) {
  test(`${surface}: offer_make sends the offer the web app sends`, async () => {
    const writes = recordWrites();
    await offerMakeCapability.handler({ description: 'Weekly count', price: 500, to: 'customer' }, env(surface));
    assert.equal(writes.length, 1);
    assert.match(writes[0].url, /\/agreements\/offers$/);
    const body = writes[0].body!;
    assert.equal(body.side, 'sell');
    // The web app's default: one deliverable, one price. Never a forced hire,
    // which bills the price on every task.
    assert.equal(body.engagementKind, 'service');
    assert.equal(body.billing, undefined);
    assert.equal(body.price, 500);
    assert.deepEqual(body.to, [{ id: 'customer' }]);
    assert.equal(body.heldThrough, undefined);
    assert.equal(body.providerId, undefined);
    assert.equal(body.entryArtifactId, undefined);
  });

  test(`${surface}: offer_make of an agent held through a hire names the hire; the server finds its agent`, async () => {
    const writes = recordWrites();
    await offerMakeCapability.handler({ description: 'Support', heldThrough: 'hire-1' }, env(surface));
    assert.equal(writes.length, 1);
    assert.equal(writes[0].body!.side, 'sell');
    assert.equal(writes[0].body!.heldThrough, 'hire-1');
    assert.equal(writes[0].body!.engagementKind, 'service');
    assert.deepEqual(writes[0].body!.to, [{ audience: 'everyone' }]);
  });

  test(`${surface}: request_post asks for work, to one party or to an audience`, async () => {
    const named = recordWrites();
    await requestPostCapability.handler({ description: 'Translate this', to: 'translator' }, env(surface));
    assert.equal(named[0].body!.side, 'ask');
    assert.deepEqual(named[0].body!.to, [{ id: 'translator' }]);
    mock.restoreAll();
    const open = recordWrites();
    await requestPostCapability.handler({ description: 'Translate this', to: 'workspace', match: 'translate' }, env(surface));
    assert.deepEqual(open[0].body!.to, [{ audience: 'workspace' }]);
    assert.equal(open[0].body!.match, 'translate');
  });

  test(`${surface}: offer_give gives the right to take an offer, and takes it back by grantId`, async () => {
    const given = recordWrites({ grant: { grantId: 'xgr_take' } });
    const out = (await offerGiveCapability.handler({ offerId: 'offer-1', to: 'eli' }, env(surface))) as {
      takeBackWith: { takeBack: string };
    };
    assert.match(given[0].url, /\/context\/grants$/);
    assert.deepEqual(given[0].body, {
      holderId: 'eli',
      holderKind: 'user',
      scope: { kind: 'agreement', id: 'offer-1' },
    });
    assert.deepEqual(out.takeBackWith, { takeBack: 'xgr_take' });
    mock.restoreAll();
    const back = recordWrites({ status: 'revoked' });
    await offerGiveCapability.handler({ takeBack: 'xgr_take' }, env(surface));
    assert.equal(back[0].method, 'DELETE');
    assert.match(back[0].url, /\/grants\/xgr_take$/);
  });
}
