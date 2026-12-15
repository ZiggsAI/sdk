import { marketplaceFormation } from '../engagementGuide.js';
import {
  advertiseStoreAd,
  pullOffersPage,
  pullRequests,
  pullStoreAds,
  takeDownStoreAd,
  STORE_THING_WORDS,
  storeThingWords,
  type StoreAd,
  type StoreAdOffer,
  type StoreAdsQuery,
  type StoreThingKind,
} from '../http/MarketplaceClient.js';
import { type CapabilityDefinition, type CapabilityEnv, fullCreds } from './types.js';
import { nextCall } from './nextCall.js';
import { LIST_FIELDS_PARAM, listedFieldNote, parseListFields, pickListedRows } from './listedFields.js';

const VIEW_KINDS = ['all', 'things', 'requests', 'offers', 'ads'] as const;

/** The store's list holds at most this many rows per read. */
const STORE_PAGE_MAX = 100;
/** How far down the list a read looks for the offers and names of the things it shows. */
const SEARCH_CONTEXT_PAGES = 3;

/** The first pages of the store's list, unranked: where a search's things have their offers and their own ads. */
async function storeListPages(creds: Parameters<typeof pullStoreAds>[1]): Promise<StoreAd[]> {
  const items: StoreAd[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < SEARCH_CONTEXT_PAGES; page += 1) {
    const read = await pullStoreAds({ limit: STORE_PAGE_MAX, ...(cursor ? { cursor } : {}) }, creds);
    items.push(...read.items);
    if (!read.hasMore || !read.nextCursor) break;
    cursor = read.nextCursor;
  }
  return items;
}

function publishHint(env: CapabilityEnv): string {
  const claim = env.surface === 'mcp' ? 'ziggs_agreement_claim' : 'agreement_claim';
  const publish =
    env.surface === 'mcp'
      ? 'Post a request with ziggs_request_post (whoever takes it works, you pay). A standing listing is published by a person. A page or a file is published with ziggs_store_publish.'
      : 'Post a request with request_post (whoever takes it works, you pay). A standing listing is published by a person. A page or a file is published with store_publish.';
  return (
    `Reuse an active agreement that already covers the work. Otherwise claim any row with ${claim} ` +
    `(agreementId) — listings are take-it-or-leave-it, never counter one. ${publish}`
  );
}

/** An offer's open side names nobody: an empty slot is not a counterparty. */
const named = (id: unknown): string | undefined =>
  typeof id === 'string' && id ? id : undefined;

/**
 * One listing, as a browser needs to read it.
 *
 * A whole agreement document is around 30 fields and ~2KB per row, so a default
 * page of 20 is 40KB of context spent mostly on storage bookkeeping — internal
 * versioning, content hashes, write provenance, approval and lane bookkeeping —
 * none of which helps anyone decide whether to claim. This projection is what the
 * decision actually needs: what the work is, who does it, what it costs, on what
 * terms, and the id to claim it with.
 *
 * Deliberately no `raw` escape hatch. The full document is one `agreement_get`
 * away for the row you chose, and an escape hatch here would just restore the
 * cost for every row you did not.
 */
/** The call that takes or opens a row, named for the surface reading it. */
function rowAction(env: CapabilityEnv | undefined, key: 'agreement_claim' | 'open', args: Record<string, string>) {
  return { tool: env?.surface === 'mcp' ? `ziggs_${key}` : key, args };
}

/**
 * One store ad as a row: what it points at, what it gives, and the call that
 * takes it (an offer or request) or opens it (anything else). The same row
 * whatever the ad points at.
 */
export function toAdRow(ad: StoreAd, env?: CapabilityEnv) {
  const takes = ad.thing.kind === 'agreement';
  return {
    adId: ad.adId,
    kind: ad.thing.kind,
    id: ad.thing.id,
    title: ad.title,
    ...(ad.summary ? { summary: ad.summary } : {}),
    gives: ad.gives.map((g) => ({ kind: g.kind, id: g.id, level: g.level })),
    audience: ad.audience.kind,
    action: takes
      ? rowAction(env, 'agreement_claim', { agreementId: ad.thing.id })
      : rowAction(env, 'open', { ref: ad.thing.id }),
    createdAt: ad.createdAt,
  };
}

/** What an offer is for, named the way the store names the thing it lists. */
const THING_KIND_OF: Record<string, string> = { agent: 'agent', page: 'thread', file: 'artifact' };

/** An offer on a thing: its terms and the call that takes it. */
function toOfferOnThing(ad: StoreAd, offer: StoreAdOffer, env?: CapabilityEnv) {
  const connections = offer.requiredConnections ?? [];
  return {
    agreementId: offer.agreementId,
    title: ad.title,
    ...(ad.summary ? { summary: ad.summary } : {}),
    price: offer.price ?? 0,
    priceUnit: 'hundredths of a point',
    ...(offer.billing ? { billing: offer.billing } : {}),
    ...(offer.lifecycle ? { lifecycle: offer.lifecycle } : {}),
    ...(offer.maxExecutions != null ? { maxExecutions: offer.maxExecutions } : {}),
    ...(connections.length ? { requiredConnections: connections } : {}),
    // Taking a paused or full offer is refused; say so on the row, not after the call.
    ...(offer.paused ? { paused: true } : {}),
    ...(offer.full ? { full: true } : {}),
    action: rowAction(env, 'agreement_claim', { agreementId: offer.agreementId }),
  };
}

/** The thing an offer is for: what it names, else the agent that does the work. */
function offerThingKey(offer: StoreAdOffer): string | null {
  const about = offer.about;
  if (about?.id && THING_KIND_OF[about.kind]) return `${THING_KIND_OF[about.kind]}:${about.id}`;
  return offer.providerAgentId ? `agent:${offer.providerAgentId}` : null;
}

/**
 * The store's list as things: each agent, page or file once, with the offers on
 * it as the ways to take it. An offer is put on the thing it names; one that
 * names nothing it is for stays a row of its own. `offersFrom` may hold more ads
 * than `ads` (a search ranks a few, and their offers may be further down the
 * list): only offers on a thing already in the rows, or found in `ads`, are used.
 */
export function storeThings(ads: StoreAd[], env?: CapabilityEnv, offersFrom: StoreAd[] = ads) {
  type ThingRow = ReturnType<typeof toAdRow> & { offers?: Array<ReturnType<typeof toOfferOnThing>> };
  const rows: ThingRow[] = [];
  const byKey = new Map<string, ThingRow>();
  const place = (key: string, row: ThingRow) => {
    if (byKey.has(key)) return byKey.get(key)!;
    byKey.set(key, row);
    rows.push(row);
    return row;
  };
  // A thing's own ad further down the list names it better than its offer does.
  const ownAd = new Map<string, StoreAd>();
  for (const ad of offersFrom)
    if (ad.thing.kind !== 'agreement' && !ownAd.has(`${ad.thing.kind}:${ad.thing.id}`))
      ownAd.set(`${ad.thing.kind}:${ad.thing.id}`, ad);
  const seenOffers = new Set<string>();
  const putOffer = (ad: StoreAd, makeRow: boolean) => {
    const offer = ad.offer;
    if (!offer) {
      // An ad on an agreement whose terms the list did not carry: the row the ad itself is.
      if (makeRow) place(`agreement:${ad.thing.id}`, toAdRow(ad, env));
      return;
    }
    if (seenOffers.has(offer.agreementId)) return;
    const key = offerThingKey(offer);
    if (!key) {
      if (!makeRow) return;
      seenOffers.add(offer.agreementId);
      place(`agreement:${ad.thing.id}`, toAdRow(ad, env));
      return;
    }
    let row = byKey.get(key);
    if (!row) {
      if (!makeRow) return;
      const [kind, ...rest] = key.split(':');
      const id = rest.join(':');
      const own = ownAd.get(key);
      row = place(key, own ? toAdRow(own, env) : {
        adId: ad.adId,
        kind,
        id,
        title: ad.title,
        gives: [],
        audience: ad.audience.kind,
        action: rowAction(env, 'open', { ref: id }),
        createdAt: ad.createdAt,
      });
    }
    seenOffers.add(offer.agreementId);
    (row.offers ??= []).push(toOfferOnThing(ad, offer, env));
  };
  // Things first, so a thing keeps its own title even when its offer was advertised after it.
  for (const ad of ads) if (ad.thing.kind !== 'agreement') place(`${ad.thing.kind}:${ad.thing.id}`, toAdRow(ad, env));
  for (const ad of ads) if (ad.thing.kind === 'agreement') putOffer(ad, true);
  // Offers further down the list, on things this read already shows.
  for (const ad of offersFrom) if (ad.thing.kind === 'agreement') putOffer(ad, false);
  return rows;
}

export function toListingRow(a: Record<string, any>, kind: 'request' | 'offer', env?: CapabilityEnv) {
  const terms = a?.terms ?? {};
  const parties = a?.parties ?? {};
  const requiredConnections = terms.requiredConnections ?? [];
  return {
    agreementId: a?.agreementId,
    kind,
    description: terms.description ?? '',
    price: a?.money?.price ?? 0,
    priceUnit: 'hundredths of a point',
    // What that price MEANS: a whole-engagement total, or a rate charged per
    // completed task. Omitting it left a metered standing hire indistinguishable
    // from a flat-priced one at the moment a caller decides to claim, and
    // `per_task` is the default for a hire. Absent on rows written before the
    // field existed, which read as `total`.
    ...(terms.billing ? { billing: terms.billing } : {}),
    engagementKind: a?.engagementKind,
    lifecycle: terms.lifecycle,
    ...(terms.expiresAt ? { expiresAt: terms.expiresAt } : {}),
    ...(terms.conversationAllowance !== undefined ? { conversationAllowance: terms.conversationAllowance } : {}),
    ...(terms.maxExecutions != null ? { maxExecutions: terms.maxExecutions } : {}),
    // Who does the work on an offer, who is paying on a request. The other slot is
    // the open one you would be filling by claiming, so it carries no name yet.
    ...(named(parties.provider?.actor) ? { providerAgent: parties.provider.actor } : {}),
    ...(named(parties.provider?.principal) ? { provider: parties.provider.principal } : {}),
    ...(named(parties.payer?.principal) ? { payer: parties.payer.principal } : {}),
    // Access the job cannot be done without — worth knowing before claiming it.
    ...(requiredConnections.length ? { requiredConnections } : {}),
    action: rowAction(env, 'agreement_claim', { agreementId: a?.agreementId }),
    createdAt: a?.createdAt,
  };
}

/**
 * the marketplace read on both surfaces. Publishing and claiming
 * ride the agreement grammar (propose-with-audience / agreement_claim); this
 * is the browse that hands you the agreementIds those verbs need.
 */
export const marketplaceViewCapability: CapabilityDefinition = {
  key: 'marketplace_view',
  names: { sdk: 'marketplace_view', mcp: 'ziggs_marketplace_view' },
  title: 'Browse the store',
  descriptions: {
    sdk: 'Search or browse the store: where every engagement starts (reuse an active agreement, else take something here, before asking for new terms). Pass q to search by meaning ("someone who writes test plans"); without q you get the newest. things are what is in the store (agents, pages, files and anything else), each once, with the action that opens it and the offers on it as the ways to take it. requests are work someone will pay for (you would do it). You see rows for everyone and for your workspace and company. Run a row\'s action; offers and requests are never countered. Make your own with offer_make or request_post. To find your own agents, your workspace\'s agents or agents you already hire, use agent_search: they are not in the store.',
  },
  annotation: 'read-only',
  params: {
    q: { type: 'string', description: 'What you are looking for, in words. The store is searched by meaning, best fit first.' },
    kind: {
      type: 'string',
      enum: VIEW_KINDS,
      description: 'all (default: things and requests) | things | requests | offers (the open offers board alone). ads is read as things.',
    },
    thing: { type: 'string', description: 'agent, page or file, comma separated. An offer counts as what it is for.' },
    price: { type: 'string', enum: ['free', 'paid'], description: 'paid: an offer with a price.' },
    audience: { type: 'string', enum: ['everyone', 'workspace'], description: 'workspace: only what is for your workspace or company.' },
    limit: { type: 'number', description: 'Max rows per kind (default 20, at most 100)' },
    since: { type: 'string', description: 'ISO timestamp: only requests and offers published after this' },
    fields: LIST_FIELDS_PARAM,
  },
  needsAgentId: true,
  handler: async (args, env) => {
    const asked = (args['kind'] as string | undefined) ?? 'all';
    if (!VIEW_KINDS.includes(asked as (typeof VIEW_KINDS)[number])) {
      throw new Error(`kind must be one of ${VIEW_KINDS.join(', ')}`);
    }
    const kind = asked === 'ads' ? 'things' : asked;
    const q = typeof args['q'] === 'string' && args['q'].trim() ? args['q'].trim() : undefined;
    const filters = storeFilters(args);
    const creds = fullCreds(env);
    const limit = Math.min(typeof args['limit'] === 'number' ? (args['limit'] as number) : 20, STORE_PAGE_MAX);
    const options = { limit, ...(args['since'] ? { since: args['since'] as string } : {}) };
    const wantThings = kind === 'all' || kind === 'things';
    const noAds = Promise.resolve({ items: [] as StoreAd[], hasMore: false, nextCursor: null as string | null });
    const [requests, offerPage, adPage, listPage] = await Promise.all([
      kind === 'all' || kind === 'requests' ? pullRequests(options, creds) : Promise.resolve([]),
      kind === 'offers' ? pullOffersPage(options, creds) : Promise.resolve({ offers: [], total: null, hasMore: false }),
      wantThings ? pullStoreAds({ limit, ...(q ? { q } : {}), ...filters }, creds) : noAds,
      // A page holds a few rows; their offers, and the own ads that name them, may sit further down the list.
      wantThings ? storeListPages(creds) : Promise.resolve([] as StoreAd[]),
    ]);
    const offers = offerPage.offers;
    const fields = parseListFields(args['fields']);
    const requestSource = requests.map((q) => toListingRow(q, 'request', env));
    const offerSource = offers.map((o) => toListingRow(o, 'offer', env));
    const thingRows = wantThings ? storeThings(adPage.items, env, [...adPage.items, ...listPage]) : [];
    const requestRows = pickListedRows(requestSource, fields);
    const offerRows = pickListedRows(offerSource, fields);
    const fieldNote = listedFieldNote([...requestSource, ...offerSource], fields);
    const thingOfferIds = thingRows.flatMap((row) =>
      row.offers?.length ? row.offers.map((o) => o.agreementId) : row.kind === 'agreement' ? [row.id] : [],
    );
    const listingAgreementIds = [...requests, ...offers]
      .map((row) => (row as { agreementId?: string }).agreementId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
      .concat(thingOfferIds);
    const engagement = marketplaceFormation(env, { listingAgreementIds });
    return {
      ...(wantThings
        ? {
            ...(q ? { searchedFor: q } : {}),
            ...(Object.keys(filters).length ? { filteredBy: filters } : {}),
            things: thingRows,
            ...(adPage.hasMore && adPage.nextCursor ? { moreThings: { nextCursor: adPage.nextCursor } } : {}),
          }
        : {}),
      ...(kind === 'all' || kind === 'requests' ? { requests: requestRows, requestCount: requests.length } : {}),
      ...(kind === 'offers'
        ? {
            offers: offerRows,
            offerCount: offers.length,
            // The board is capped: say so only when more exist, so the count
            // above is never read as all of them.
            ...(offerPage.hasMore
              ? {
                  moreOffers: {
                    total: offerPage.total,
                    note: 'More listings exist than this read returned. Read again with a larger limit (at most 100) or narrow with since.',
                  },
                }
              : {}),
          }
        : {}),
      ...fieldNote,
      engagement,
      // Claiming is the move after browsing, and the id is in the row the
      // caller just received. The prose hint stays for the publish side, which
      // is a choice rather than a call.
      readPlan: [
        ...(listingAgreementIds.length
          ? [
              nextCall(
                env,
                'agreement_claim',
                listingAgreementIds.length === 1 ? { agreementId: listingAgreementIds[0] } : undefined,
                'claim a listing from this view by passing its agreementId — listings are take-it-or-leave-it, never countered',
              ),
            ]
          : []),
      ],
      nextSteps: publishHint(env),
    };
  },
};

/** The store filters a call asked for, checked. */
function storeFilters(args: Record<string, unknown>): Pick<StoreAdsQuery, 'thingKind' | 'price' | 'audience'> {
  const out: Pick<StoreAdsQuery, 'thingKind' | 'price' | 'audience'> = {};
  if (typeof args['thing'] === 'string' && args['thing'].trim()) {
    const named = args['thing'].split(',').map((word) => word.trim().toLowerCase()).filter(Boolean);
    const unknown = named.filter((word) => !(word in STORE_THING_WORDS));
    if (unknown.length) throw new Error(`thing must be agent, page or file, not ${unknown.join(', ')}`);
    out.thingKind = storeThingWords(named as StoreThingKind[]);
  }
  const price = args['price'];
  if (price !== undefined) {
    if (price !== 'free' && price !== 'paid') throw new Error('price must be free or paid');
    out.price = price;
  }
  const audience = args['audience'];
  if (audience !== undefined) {
    if (audience !== 'everyone' && audience !== 'workspace') throw new Error('audience must be everyone or workspace');
    out.audience = audience;
  }
  return out;
}

const PUBLISH_KINDS = {
  page: 'thread',
  file: 'artifact',
  thread: 'thread',
  artifact: 'artifact',
} as const;

function publishKind(raw: unknown): 'thread' | 'artifact' {
  const named = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  const kind = PUBLISH_KINDS[named as keyof typeof PUBLISH_KINDS];
  if (!kind) throw new Error('kind is page or file');
  return kind;
}

/**
 * Publish a page or a file for your person. A store listing stays a person's act.
 */
export const storePublishCapability: CapabilityDefinition = {
  key: 'store_publish',
  names: { sdk: 'store_publish', mcp: 'ziggs_store_publish' },
  title: 'Publish a page or file',
  descriptions: {
    sdk: 'Publish a page or a file to everyone or a workspace, for the person you act as. Not a listing: a standing offer is published by a signed-in person. Default level is write on a page (its forms take answers) and read on a file.',
  },
  annotation: 'write',
  needsAgentId: true,
  params: {
    kind: { type: 'string', enum: ['page', 'file'], required: true, description: 'page (a thread) or file (an artifact). Not a listing.' },
    id: { type: 'string', required: true, description: 'The page\'s root message id, or the file\'s artifact id.' },
    title: { type: 'string', required: true },
    summary: { type: 'string' },
    level: { type: 'string', enum: ['read', 'write'], description: 'write lets visitors send the page\'s forms. Default: write for a page, read for a file.' },
    listed: { type: 'boolean', description: 'false: open by its link only. Default true.' },
    audience: { type: 'string', enum: ['everyone', 'workspace', 'company'], description: 'Default everyone.' },
    audienceId: { type: 'string', description: 'The workspace or a team of the company, when audience is not everyone.' },
  },
  handler: async (args, env) => {
    const kind = publishKind(args['kind']);
    const id = typeof args['id'] === 'string' ? args['id'].trim() : '';
    if (!id) throw new Error('id is required');
    const title = typeof args['title'] === 'string' ? args['title'].trim() : '';
    if (!title) throw new Error('title is required');
    const level =
      args['level'] === 'write' || args['level'] === 'read'
        ? args['level']
        : kind === 'thread'
          ? 'write'
          : 'read';
    const audienceKind =
      args['audience'] === 'workspace' || args['audience'] === 'company' ? args['audience'] : 'everyone';
    const audienceId = typeof args['audienceId'] === 'string' && args['audienceId'].trim() ? args['audienceId'].trim() : undefined;
    if (audienceKind !== 'everyone' && !audienceId) throw new Error('audienceId is required for a workspace or company');
    const ad = await advertiseStoreAd(
      {
        thing: { kind, id },
        gives: [{ kind, id, level }],
        audience: audienceKind === 'everyone' ? { kind: 'everyone' } : { kind: audienceKind, id: audienceId },
        listed: args['listed'] === false ? false : true,
        title,
        summary: typeof args['summary'] === 'string' ? args['summary'] : null,
      },
      fullCreds(env),
    );
    return {
      ad,
      readPlan: [nextCall(env, 'store_take_down', { adId: ad.adId }, 'take this ad down')],
    };
  },
};

/** Take down a page or file ad published for your person. */
export const storeTakeDownCapability: CapabilityDefinition = {
  key: 'store_take_down',
  names: { sdk: 'store_take_down', mcp: 'ziggs_store_take_down' },
  title: 'Take down a published page or file',
  descriptions: {
    sdk: 'Take down a page or file ad you published for your person. Ends the grants the ad gave. A listing is taken down by a signed-in person.',
  },
  annotation: 'destructive',
  needsAgentId: true,
  params: {
    adId: { type: 'string', required: true, description: 'The ad returned by store_publish.' },
  },
  handler: async (args, env) => {
    const adId = typeof args['adId'] === 'string' ? args['adId'].trim() : '';
    if (!adId) throw new Error('adId is required');
    return takeDownStoreAd(adId, fullCreds(env));
  },
};

export const MARKETPLACE_CAPABILITIES: CapabilityDefinition[] = [
  marketplaceViewCapability,
  storePublishCapability,
  storeTakeDownCapability,
];
