import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Creds } from '@ziggs-ai/api-client';
import { createZiggsMcpServer } from '../src/server.js';
import type { ZiggsMcpConfig } from '../src/config.js';
import { setMcpGatewayRunnerForTests } from '../src/mcpConnectionTools.js';
import { callJson, callText, callZiggsTool, surfaceTools } from './support/surface.js';

/**
 * ziggs_app_list: the apps shared with the caller, MCP server or built-in
 * connector alike, from GET /connections/apps. Naming one app shows what it
 * can do: a connector's actions from the held-app list, an MCP server's tools
 * through the gateway. Never a credential.
 */
async function connectedClient(
  cfg: Partial<ZiggsMcpConfig> = { directConnection: true },
): Promise<Client> {
  const server = createZiggsMcpServer(
    { operatorKey: 'op', agentId: 'agent-1' } as unknown as Creds,
    cfg as ZiggsMcpConfig,
  );
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test-client', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

function app(over: Record<string, unknown> = {}) {
  return {
    app: 'conn-gh',
    grantId: 'grant-gh',
    name: 'github',
    kind: 'connector',
    provider: 'github',
    givenBy: { id: 'user-1', name: 'Ana' },
    heldBy: 'you',
    allowed: null,
    resources: null,
    endsAt: null,
    ...over,
  };
}

const linear = app({
  app: 'conn-linear',
  grantId: 'grant-linear',
  name: 'Linear',
  kind: 'mcp',
  provider: 'mcp',
  heldBy: 'your person',
});

/** Answer each backend path from a table; anything else is a test failure. */
function backend(routes: Record<string, () => Response>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const path = new URL(String(url)).pathname;
    const route = routes[path];
    return route ? route() : new Response(`unexpected ${path}`, { status: 500 });
  });
  return calls;
}

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });

describe('ziggs_app_list', () => {
  afterEach(() => {
    mock.restoreAll();
    setMcpGatewayRunnerForTests(null);
  });

  it('describes apps of both kinds and never names a call the door lacks', async () => {
    for (const cfg of [{ directConnection: true }, { directConnection: false }]) {
      const client = await connectedClient(cfg);
      const tool = (await surfaceTools(client)).find((t) => t.name === 'ziggs_app_list');
      assert.ok(tool, 'ziggs_app_list is on every door');
      assert.match(tool.description, /MCP servers, connectors/);
      assert.equal(tool.annotations.readOnlyHint, true);
      assert.doesNotMatch(tool.description, /ziggs_app_call/);
      await client.close();
    }
  });

  it('lists the apps from GET /connections/apps, impersonating the agent', async () => {
    const calls = backend({ '/connections/apps': json({ apps: [app(), linear] }) });
    const client = await connectedClient();
    const out = callJson<{ apps: Array<{ app: string; kind: string; givenBy: { name: string } }> }>(
      await callZiggsTool(client, 'ziggs_app_list', {}),
    );

    assert.equal(calls.length, 1);
    assert.match(calls[0]!.url, /\/connections\/apps$/);
    assert.equal(calls[0]!.init.method, 'GET');
    const headers = calls[0]!.init.headers as Record<string, string>;
    assert.equal(headers['X-Agent-Id'], 'agent-1');
    assert.equal(headers['Authorization'], 'Bearer op');
    assert.deepEqual(
      out.apps.map((a) => [a.app, a.kind, a.givenBy.name]),
      [
        ['conn-gh', 'connector', 'Ana'],
        ['conn-linear', 'mcp', 'Ana'],
      ],
    );
    await client.close();
  });

  it('names a connector by name and shows the actions its grant allows', async () => {
    const calls = backend({
      '/connections/apps': json({
        apps: [
          app({
            allowed: ['repo:read', 'issue:create'],
            actions: ['repo:read', 'issue:create'],
          }),
        ],
      }),
    });
    const client = await connectedClient();
    const out = callJson<{ app: string; grantId: string; actions: string[]; note: string }>(
      await callZiggsTool(client, 'ziggs_app_list', { app: 'GitHub' }),
    );
    assert.deepEqual(
      calls.map((c) => new URL(c.url).pathname),
      ['/connections/apps'],
    );
    assert.equal(out.app, 'conn-gh');
    assert.equal(out.grantId, 'grant-gh');
    assert.deepEqual(out.actions, ['repo:read', 'issue:create']);
    assert.match(out.note, /ziggs_app_call/);
    await client.close();
  });

  it('on a directory connection does not name ziggs_app_call', async () => {
    backend({
      '/connections/apps': json({
        apps: [
          app({
            allowed: ['repo:read'],
            actions: ['repo:read'],
          }),
        ],
      }),
    });
    const client = await connectedClient({ directConnection: false });
    const out = callJson<{ note: string }>(
      await callZiggsTool(client, 'ziggs_app_list', { app: 'GitHub' }),
    );
    assert.match(out.note, /only inspect/i);
    assert.doesNotMatch(out.note, /ziggs_app_call/);
    await client.close();
  });

  it('names an MCP app by id and lists its tools through the gateway, schemas on request', async () => {
    backend({ '/connections/apps': json({ apps: [app(), linear] }) });
    const seen: Array<{ url: string; grantId?: string }> = [];
    setMcpGatewayRunnerForTests(async (target, run) => {
      seen.push({ url: target.url.toString(), grantId: target.headers['x-grant-id'] });
      const fake = {
        listTools: async () => ({
          tools: [
            { name: 'list_issues', description: 'List issues', inputSchema: { type: 'object', properties: { team: { type: 'string' } } } },
            { name: 'create_issue', description: 'Create one', inputSchema: { type: 'object' } },
          ],
        }),
      };
      return run(fake as unknown as Client);
    });
    const client = await connectedClient();

    const names = callJson<{ tools: Array<{ name: string; inputSchema?: unknown }>; note?: string }>(
      await callZiggsTool(client, 'ziggs_app_list', { app: 'conn-linear' }),
    );
    assert.deepEqual(names.tools.map((t) => t.name), ['list_issues', 'create_issue']);
    assert.ok(names.tools.every((t) => !('inputSchema' in t)), 'names and descriptions only');
    assert.match(names.note ?? '', /tools/);

    const full = callJson<{ tools: Array<{ name: string; inputSchema?: unknown }>; notFound?: string[] }>(
      await callZiggsTool(client, 'ziggs_app_list', { app: 'Linear', tools: ['list_issues', 'nope'] }),
    );
    assert.deepEqual(full.tools.map((t) => t.name), ['list_issues']);
    assert.deepEqual(full.tools[0]!.inputSchema, { type: 'object', properties: { team: { type: 'string' } } });
    assert.deepEqual(full.notFound, ['nope']);

    assert.equal(seen.length, 2);
    for (const s of seen) {
      assert.match(s.url, /\/connections\/conn-linear\/mcp$/);
      assert.equal(s.grantId, 'grant-linear');
    }
    await client.close();
  });

  it('refuses an app that is not shared, naming the ones that are', async () => {
    backend({ '/connections/apps': json({ apps: [app(), linear] }) });
    const client = await connectedClient();
    const result = await callZiggsTool(client, 'ziggs_app_list', { app: 'notion' });
    assert.equal((result as { isError?: boolean }).isError, true);
    const message = callJson<{ error: { message: string } }>(result).error.message;
    assert.match(message, /No app "notion" is shared with you/);
    assert.match(message, /github \(conn-gh\), Linear \(conn-linear\)/);
    await client.close();
  });

  it('surfaces a backend error as a tool error', async () => {
    backend({ '/connections/apps': () => new Response('{"message":"boom"}', { status: 500 }) });
    const client = await connectedClient();
    const result = await callZiggsTool(client, 'ziggs_app_list', {});
    assert.equal((result as { isError?: boolean }).isError, true);
    assert.match(callText(result), /UPSTREAM_ERROR/);
    assert.match(callText(result), /boom/);
    await client.close();
  });

  it('withholds a list that looks like it leaked a token', async () => {
    backend({
      '/connections/apps': json({
        apps: [app({ resources: ['gho_abcdefghijklmnopqrstuvwxyz0123456789'] })],
      }),
    });
    const client = await connectedClient();
    const result = await callZiggsTool(client, 'ziggs_app_list', {});
    assert.equal((result as { isError?: boolean }).isError, true);
    assert.match(callText(result), /token-leak guard/);
    await client.close();
  });
});
