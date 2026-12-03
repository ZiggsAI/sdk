import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { marketplaceViewCapability } from '../src/capabilities/marketplace.js';
import { configureApiClient } from '../src/config.js';

configureApiClient({ httpUrl: 'http://store.test' });
afterEach(() => mock.restoreAll());

const ad = (kind: string, id: string) => ({
  adId: `ad-${id}`,
  thing: { kind, id },
  gives: [{ kind, id, level: 'read' }],
  audience: { kind: 'everyone' },
  publisherId: 'user-ann',
  title: `A ${kind}`,
  summary: null,
  createdAt: '2026-12-03T00:00:00.000Z',
});

test('the store read lists ads in one row shape, each with the call that opens or takes it', async () => {
  const urls: string[] = [];
  mock.method(globalThis, 'fetch', async (url: string) => {
    urls.push(String(url));
    return Response.json({ items: [ad('thread', 'page-1'), ad('artifact', 'file-1'), ad('agreement', 'offer-1')], hasMore: false, nextCursor: null });
  });
  const out = (await marketplaceViewCapability.handler({ kind: 'ads' }, {
    creds: { operatorKey: 'test', agentId: 'agent-1' },
    surface: 'mcp',
    webUrl: 'http://localhost:1234',
  })) as { ads: Array<{ kind: string; id: string; action: { tool: string; args: Record<string, string> } }>; offers?: unknown };
  assert.deepEqual(urls.map((u) => new URL(u).pathname), ['/store/ads']);
  assert.equal(out.offers, undefined);
  assert.deepEqual(
    out.ads.map((row) => [row.kind, row.action.tool, row.action.args]),
    [
      ['thread', 'ziggs_open', { ref: 'page-1' }],
      ['artifact', 'ziggs_open', { ref: 'file-1' }],
      ['agreement', 'ziggs_agreement_claim', { agreementId: 'offer-1' }],
    ],
  );
});
