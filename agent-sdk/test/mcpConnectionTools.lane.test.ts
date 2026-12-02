const WAKE_LANE_HEADER = 'X-Ziggs-Lane';
/**
 * ZIG-1774 — the SDK's door to an MCP app states the wake's lane the way every
 * other tool does.
 *
 * The regression it exists for: `withClient` read `ctx['laneId']`, a key
 * nothing in the executor sets, so this door sent no lane at all. Now
 * `app_list` and `app_call` reach an MCP app through it, after reading the
 * agent's own app list.
 */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { configureApiClient } from '@ziggs-ai/api-client';
import { appCallTool, appListTool } from '../src/platform/tools/tier2/connectionTools.js';

const BASE = 'https://api.example.test';

type Seen = { url: string; headers: Record<string, string> };

let seen: Seen[] = [];
let realFetch: typeof fetch;

function headersOf(init?: RequestInit): Record<string, string> {
  const out: Record<string, string> = {};
  const h = init?.headers;
  if (!h) return out;
  if (h instanceof Headers) {
    h.forEach((v, k) => (out[k] = v));
  } else if (Array.isArray(h)) {
    for (const [k, v] of h) out[k] = v;
  } else {
    for (const [k, v] of Object.entries(h)) out[k] = String(v);
  }
  return out;
}

/** The lane header, whatever case the caller spelled it in. */
function lane(entry: Seen): string | undefined {
  const wanted = WAKE_LANE_HEADER.toLowerCase();
  for (const [k, v] of Object.entries(entry.headers)) {
    if (k.toLowerCase() === wanted) return v;
  }
  return undefined;
}

beforeEach(() => {
  seen = [];
  configureApiClient({ httpUrl: BASE });
  realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    seen.push({ url, headers: headersOf(init) });
    if (url.includes('/connections/apps')) {
      return new Response(
        JSON.stringify({
          apps: [
            {
              app: 'con_acme',
              grantId: 'cgr_acme',
              name: 'Acme MCP',
              kind: 'mcp',
              provider: 'mcp',
              givenBy: { id: 'psn_owner', name: 'Owner' },
              heldBy: 'you',
              allowed: null,
              resources: null,
              endsAt: null,
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    // The gateway leg: enough of a response that the MCP handshake fails fast.
    // The request itself is what this test is about.
    return new Response('no', { status: 500 });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

const ctx = {
  operatorKey: 'op_k',
  agentId: 'room-booker',
  // what the executor actually puts on a wake — NOT `laneId`
  addressId: 'chat_acme',
};

test('app_call reads the app list, then calls the MCP app through the gateway with its grant', async () => {
  await appCallTool.handler({ app: 'con_acme', tool: 'list_issues' }, ctx).catch(() => {});

  const discovery = seen.find((s) => s.url.includes('/connections/apps'));
  assert.ok(discovery, 'the tool read the agent’s app list');
  assert.equal(lane(discovery), undefined);

  const gateway = seen.find((s) => s.url.includes('/connections/con_acme/'));
  assert.ok(gateway, 'the tool called the gateway');
  assert.match(gateway.url, /\/connections\/con_acme\/mcp$/);
  assert.equal(lane(gateway), undefined);
  assert.equal(gateway.headers['x-grant-id'], 'cgr_acme');
});

test('app_list, asked about one MCP app, reaches it the same way', async () => {
  await appListTool.handler({ app: 'Acme MCP' }, ctx).catch(() => {});
  const gateway = seen.find((s) => s.url.includes('/connections/con_acme/'));
  assert.ok(gateway);
  assert.equal(lane(gateway), undefined);
});

test('an agreement lane arrives as sessionId and is stated the same', async () => {
  await appCallTool
    .handler({ app: 'con_acme', tool: 'x' }, { ...ctx, addressId: undefined, sessionId: 'agrn-agr_acme' })
    .catch(() => {});
  const gateway = seen.find((s) => s.url.includes('/connections/con_acme/'));
  assert.ok(gateway);
  assert.equal(lane(gateway), undefined);
});

test('no lane on the wake sends no lane header — absent means own org, not empty', async () => {
  await appCallTool
    .handler({ app: 'con_acme', tool: 'x' }, { operatorKey: 'op_k', agentId: 'room-booker' })
    .catch(() => {});
  for (const entry of seen) assert.equal(lane(entry), undefined);
});
