import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  marketplaceViewCapability,
  storePublishCapability,
  storeTakeDownCapability,
} from '../src/capabilities/marketplace.js';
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

const env = { creds: { operatorKey: 'test', agentId: 'agent-1' }, surface: 'mcp' as const, webUrl: 'http://localhost:1234' };

type Row = { kind: string; id: string; title: string; action: { tool: string; args: Record<string, string> }; offers?: Array<{ agreementId: string; price: number; paused?: boolean; action: { tool: string; args: Record<string, string> } }> };

/** An ad on an offer, as the store's list carries it. */
const offerAd = (id: string, about: { kind: string; id: string } | null, over: Record<string, unknown> = {}) => ({
  ...ad('agreement', id),
  title: `Offer ${id}`,
  offer: { agreementId: id, price: 300, billing: 'per_task', lifecycle: null, maxExecutions: null, requiredConnections: [], paused: false, full: false, providerAgentId: null, about, ...over },
});

test('the store read lists things in one row shape, each with the call that opens it', async () => {
  const urls: string[] = [];
  mock.method(globalThis, 'fetch', async (url: string) => {
    urls.push(String(url));
    return Response.json({ items: [ad('thread', 'page-1'), ad('artifact', 'file-1'), ad('agreement', 'offer-1')], hasMore: false, nextCursor: null });
  });
  // `ads` is still read, as things.
  const out = (await marketplaceViewCapability.handler({ kind: 'ads' }, env)) as { things: Row[]; offers?: unknown };
  // Only the store's list is read, never the old offers board.
  assert.deepEqual([...new Set(urls.map((u) => new URL(u).pathname))], ['/store/ads']);
  assert.equal(out.offers, undefined);
  assert.deepEqual(
    out.things.map((row) => [row.kind, row.action.tool, row.action.args]),
    [
      ['thread', 'ziggs_open', { ref: 'page-1' }],
      ['artifact', 'ziggs_open', { ref: 'file-1' }],
      // An offer that names nothing it is for stays a row of its own.
      ['agreement', 'ziggs_agreement_claim', { agreementId: 'offer-1' }],
    ],
  );
});

test('each thing is listed once, with the offers on it as the ways to take it', async () => {
  mock.method(globalThis, 'fetch', async () =>
    Response.json({
      items: [
        // The offer was advertised after the agent; the agent keeps its own title.
        offerAd('offer-a', { kind: 'agent', id: 'writer' }),
        { ...ad('agent', 'writer'), title: 'Test writer' },
        { ...ad('agent', 'writer'), adId: 'ad-writer-ws', audience: { kind: 'workspace', id: 'ws' } },
        offerAd('offer-b', null, { providerAgentId: 'writer', paused: true }),
        offerAd('offer-c', { kind: 'file', id: 'f-9' }),
      ],
      hasMore: false,
      nextCursor: null,
    }),
  );
  const out = (await marketplaceViewCapability.handler({ kind: 'things' }, env)) as { things: Row[] };
  assert.deepEqual(out.things.map((row) => [row.kind, row.id]), [['agent', 'writer'], ['artifact', 'f-9']]);
  const [writer, file] = out.things;
  assert.equal(writer.title, 'Test writer');
  assert.deepEqual(writer.offers?.map((o) => [o.agreementId, o.price, o.paused ?? false, o.action.tool]), [
    ['offer-a', 300, false, 'ziggs_agreement_claim'],
    ['offer-b', 300, true, 'ziggs_agreement_claim'],
  ]);
  // A file only its offer lists still gets its row, opened by its id.
  assert.deepEqual(file.action.args, { ref: 'f-9' });
  assert.deepEqual(file.offers?.map((o) => o.agreementId), ['offer-c']);
});

test('a search asks the store by meaning, keeps its order, and finds the offers on what it found further down the list', async () => {
  const urls: URL[] = [];
  mock.method(globalThis, 'fetch', async (raw: string) => {
    const url = new URL(raw);
    urls.push(url);
    if (url.pathname !== '/store/ads') return Response.json([]);
    return url.searchParams.get('q')
      ? Response.json({ items: [{ ...ad('agent', 'planner'), title: 'Test planner' }, ad('thread', 'page-2'), offerAd('offer-s', { kind: 'agent', id: 'sheets' })], hasMore: true, nextCursor: 'c2' })
      : Response.json({
          items: [
            offerAd('offer-p', { kind: 'agent', id: 'planner' }),
            offerAd('offer-x', { kind: 'agent', id: 'other' }),
            offerAd('offer-s', { kind: 'agent', id: 'sheets' }),
            { ...ad('agent', 'sheets'), title: 'Sheet maker' },
          ],
          hasMore: false,
          nextCursor: null,
        });
  });
  const out = (await marketplaceViewCapability.handler({ q: '  someone who writes test plans ' }, env)) as {
    searchedFor: string;
    things: Row[];
    moreThings?: { nextCursor: string };
    requests: unknown[];
  };
  const searched = urls.find((u) => u.searchParams.get('q'));
  assert.equal(searched?.searchParams.get('q'), 'someone who writes test plans');
  assert.equal(out.searchedFor, 'someone who writes test plans');
  assert.deepEqual(out.things.map((row) => row.id), ['planner', 'page-2', 'sheets']);
  // Found only by its offer: named by its own ad further down, not by the offer's words.
  assert.equal(out.things[2].title, 'Sheet maker');
  // Only the offer on what the search found, not every offer further down.
  assert.deepEqual(out.things[0].offers?.map((o) => o.agreementId), ['offer-p']);
  assert.deepEqual(out.moreThings, { nextCursor: 'c2' });
  assert.ok(Array.isArray(out.requests));
  // The old offers board is not read for things.
  assert.equal(urls.some((u) => u.pathname.startsWith('/marketplace/offers')), false);
});

test('the filters go to the store list in the words its rows use, and a wrong one is refused', async () => {
  const urls: URL[] = [];
  mock.method(globalThis, 'fetch', async (url: string) => {
    urls.push(new URL(String(url)));
    return Response.json({ items: [], hasMore: false, nextCursor: null });
  });
  const out = (await marketplaceViewCapability.handler(
    { kind: 'things', q: 'test plans', thing: 'page, file', price: 'paid', audience: 'workspace' },
    env,
  )) as { filteredBy?: Record<string, unknown> };
  const asked = urls.find((u) => u.searchParams.get('q') === 'test plans')!;
  assert.equal(asked.searchParams.get('thingKind'), 'thread,page,artifact,file');
  assert.equal(asked.searchParams.get('price'), 'paid');
  assert.equal(asked.searchParams.get('audience'), 'workspace');
  assert.deepEqual(out.filteredBy, { thingKind: ['thread', 'page', 'artifact', 'file'], price: 'paid', audience: 'workspace' });
  // The pages read only to name things and attach offers stay unfiltered.
  assert.ok(urls.some((u) => !u.searchParams.has('thingKind')));

  for (const bad of [{ thing: 'song' }, { price: 'cheap' }, { audience: 'mine' }])
    await assert.rejects(() => marketplaceViewCapability.handler({ kind: 'things', ...bad }, env));
});

test('publishing a page posts an ad for the person; a listing kind is refused here', async () => {
  const posts: Array<{ url: string; body: unknown }> = [];
  mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    posts.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null });
    return Response.json({
      ad: {
        adId: 'ad-1',
        thing: { kind: 'thread', id: 'page-1' },
        gives: [{ kind: 'thread', id: 'page-1', level: 'write' }],
        audience: { kind: 'everyone' },
        publisherId: 'ana',
        title: 'Open day',
        summary: null,
        createdAt: '2026-12-15T00:00:00.000Z',
      },
    });
  });
  const out = (await storePublishCapability.handler(
    { kind: 'page', id: 'page-1', title: 'Open day' },
    env,
  )) as { ad: { adId: string; publisherId: string } };
  assert.equal(new URL(posts[0].url).pathname, '/store/ads');
  assert.deepEqual(posts[0].body, {
    thing: { kind: 'thread', id: 'page-1' },
    gives: [{ kind: 'thread', id: 'page-1', level: 'write' }],
    audience: { kind: 'everyone' },
    listed: true,
    title: 'Open day',
    summary: null,
  });
  assert.equal(out.ad.adId, 'ad-1');
  assert.equal(out.ad.publisherId, 'ana');
  await assert.rejects(() => storePublishCapability.handler({ kind: 'agreement', id: 'agr-1', title: 'A listing' }, env), /page or file/);
});

test('taking an ad down deletes it by id', async () => {
  mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    assert.equal(new URL(String(url)).pathname, '/store/ads/ad-1');
    assert.equal(init?.method, 'DELETE');
    return Response.json({ adId: 'ad-1', revokedGrants: 3 });
  });
  const out = await storeTakeDownCapability.handler({ adId: 'ad-1' }, env);
  assert.deepEqual(out, { adId: 'ad-1', revokedGrants: 3 });
});
