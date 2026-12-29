import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appCallCapability, appListCapability } from '../src/capabilities/apps.js';
import type { CapabilityEnv } from '../src/capabilities/types.js';

const app = (
  id: string,
  name: string,
  kind: 'mcp' | 'connector',
  giver: string,
  extra: { actions?: string[] | null; allowed?: string[] | null } = {},
) => ({
  app: id,
  grantId: `cgr_${id}`,
  name,
  kind,
  provider: kind === 'mcp' ? 'mcp' : name,
  givenBy: { id: `psn_${giver}`, name: giver },
  heldBy: 'you' as const,
  allowed: extra.allowed ?? null,
  resources: null,
  endsAt: null,
  actions: extra.actions,
});

function stub(t: { after: (fn: () => void) => void }, routes: Record<string, unknown>): string[] {
  const urls: string[] = [];
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  globalThis.fetch = (async (url: unknown) => {
    urls.push(String(url));
    const key = Object.keys(routes).find((k) => String(url).includes(k));
    if (!key) throw new Error(`unstubbed fetch: ${String(url)}`);
    const body = routes[key];
    return {
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => JSON.stringify(body),
      json: async () => body,
    };
  }) as unknown as typeof globalThis.fetch;
  return urls;
}

const env = (surface: 'sdk' | 'mcp'): CapabilityEnv => ({
  creds: { operatorKey: 'op_test', agentId: 'agent_7' },
  baseUrl: 'https://api.example.test',
  surface,
});

test('a name two apps share is refused, naming both by id, and nothing is called', async (t) => {
  const urls = stub(t, {
    '/connections/apps': {
      apps: [app('con_a', 'github', 'connector', 'Dana'), app('con_b', 'github', 'connector', 'Sam')],
    },
  });
  await assert.rejects(
    appCallCapability.handler({ app: 'GitHub', tool: 'file:read', args: {} }, env('sdk')),
    /2 apps are named "GitHub"\. Name one by its id: con_a \(given by Dana\), con_b \(given by Sam\)/,
  );
  assert.deepEqual(urls.filter((u) => u.includes('/proxy')), []);
});

test('an app named by its id is used even when its name is shared', async (t) => {
  const urls = stub(t, {
    '/connections/apps': {
      apps: [app('con_a', 'github', 'connector', 'Dana'), app('con_b', 'github', 'connector', 'Sam')],
    },
    '/connections/con_b/proxy': { result: { ok: true } },
  });
  const out = (await appCallCapability.handler(
    { app: 'con_b', tool: 'file:read', args: {} },
    env('sdk'),
  )) as { app: string };
  assert.equal(out.app, 'con_b');
  assert.ok(urls.some((u) => u.endsWith('/connections/con_b/proxy')));
});

test('a connector named in app_list names the call tool of the surface it is read on', async (t) => {
  const urls = stub(t, {
    '/connections/apps': {
      apps: [
        app('con_r', 'roeto', 'connector', 'Dana', {
          actions: ['clients.search'],
        }),
      ],
    },
  });
  const sdk = (await appListCapability.handler({ app: 'roeto' }, env('sdk'))) as {
    note: string;
    actions: string[];
  };
  assert.deepEqual(sdk.actions, ['clients.search']);
  assert.match(sdk.note, /^Call one with app_call:/);
  const mcp = (await appListCapability.handler({ app: 'roeto' }, env('mcp'))) as {
    note: string;
  };
  assert.match(mcp.note, /^Call one with ziggs_app_call:/);
  assert.equal(
    urls.filter((u) => u.includes('/connections/providers')).length,
    0,
    'app_list must not open the provider catalog',
  );
});

test('a list-only connection does not recommend a call tool it does not have', async (t) => {
  stub(t, {
    '/connections/apps': {
      apps: [
        app('con_r', 'roeto', 'connector', 'Dana', {
          actions: ['clients.search'],
        }),
      ],
    },
  });
  const listOnly = {
    ...env('mcp'),
    appCallAvailable: false,
  };
  const out = (await appListCapability.handler({ app: 'roeto' }, listOnly)) as {
    note: string;
  };
  assert.match(out.note, /only inspect/i);
  assert.doesNotMatch(out.note, /ziggs_app_call|app_call/);
});

const leadsCreate = {
  name: 'leads.create',
  description: null,
  inputSchema: { type: 'object', properties: { phone: { type: 'string' } }, required: ['phone'] },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  unspecified: [],
};

test('naming actions of a built-in app says what they take, on every surface alike', async (t) => {
  const urls = stub(t, {
    '/connections/apps/con_r/actions': {
      app: 'con_r',
      grantId: 'cgr_con_r',
      actions: [leadsCreate],
      notFound: ['sales.create'],
    },
    '/connections/apps': {
      apps: [app('con_r', 'roeto', 'connector', 'Dana', { actions: ['leads.create'] })],
    },
  });
  const ask = { app: 'roeto', tools: ['leads.create', 'sales.create'] };
  const sdk = (await appListCapability.handler(ask, env('sdk'))) as Record<string, unknown>;
  assert.deepEqual(sdk['tools'], [leadsCreate]);
  assert.deepEqual(sdk['notFound'], ['sales.create']);
  assert.equal(sdk['actions'], undefined);
  assert.deepEqual(await appListCapability.handler(ask, env('mcp')), sdk);
  assert.ok(urls[1]!.endsWith('/connections/apps/con_r/actions?name=leads.create&name=sales.create'));

  const listOnly = (await appListCapability.handler(ask, {
    ...env('mcp'),
    appCallAvailable: false,
  })) as { note: string; tools: unknown[] };
  assert.deepEqual(listOnly.tools, [leadsCreate]);
  assert.match(listOnly.note, /only inspect/);
  assert.doesNotMatch(listOnly.note, /app_call/);
});

test('the first list and a named app ask for no inputs', async (t) => {
  const urls = stub(t, {
    '/connections/apps': {
      apps: [app('con_r', 'roeto', 'connector', 'Dana', { actions: ['leads.create'] })],
    },
  });
  await appListCapability.handler({}, env('sdk'));
  const named = (await appListCapability.handler({ app: 'roeto' }, env('sdk'))) as { note: string };
  assert.match(named.note, /Pass tools:\["<action>"\]/);
  assert.equal(urls.filter((u) => u.includes('/actions')).length, 0);
});

test('two accounts with one name: the inputs are not read from a guess', async (t) => {
  const urls = stub(t, {
    '/connections/apps': {
      apps: [app('con_a', 'roeto', 'connector', 'Dana'), app('con_b', 'roeto', 'connector', 'Sam')],
    },
  });
  await assert.rejects(
    appListCapability.handler({ app: 'roeto', tools: ['leads.create'] }, env('sdk')),
    /Name one by its id: con_a .*con_b/,
  );
  assert.equal(urls.filter((u) => u.includes('/actions')).length, 0);
});

test('an MCP tool keeps the hints its server declared, and none it did not', async (t) => {
  stub(t, { '/connections/apps': { apps: [app('con_m', 'linear', 'mcp', 'Dana')] } });
  const out = (await appListCapability.handler(
    { app: 'linear' },
    {
      ...env('sdk'),
      mcpGateway: {
        listTools: async () => [
          { name: 'list_issues', annotations: { readOnlyHint: true } },
          { name: 'create_issue' },
        ],
        callTool: async () => assert.fail('listing calls no tool'),
      },
    },
  )) as { tools: unknown[] };
  assert.deepEqual(out.tools, [
    { name: 'list_issues', description: null, annotations: { readOnlyHint: true } },
    { name: 'create_issue', description: null },
  ]);
});
