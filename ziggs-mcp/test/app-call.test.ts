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
 * ziggs_app_call runs one tool of an app shared with the caller. Ziggs routes
 * it by the app's kind: a built-in connector through the backend proxy (grant
 * check and vault decrypt happen server-side, and the MCP layer mirrors the
 * backend leak-guard), an MCP server through the gateway. The caller never
 * sees the credential.
 *
 * It is reachable only on a connection the caller configured themselves with
 * an operator key, not on the listed surface a connected assistant gets (a
 * token the OAuth consent flow minted): a tool that takes a target name plus
 * a freeform payload is the shape a store reviewer cannot read.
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

const github = {
  app: 'conn-1',
  grantId: 'grant-1',
  name: 'github',
  kind: 'connector',
  provider: 'github',
  givenBy: { id: 'user-1', name: 'Ana' },
  heldBy: 'you',
  allowed: null,
  resources: null,
  endsAt: null,
};
const linear = { ...github, app: 'conn-mcp', grantId: 'grant-mcp', name: 'Linear', kind: 'mcp', provider: 'mcp' };

/** The app list, then whatever the proxy answers. */
function backend(proxy: () => Response) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const path = new URL(String(url)).pathname;
    if (path === '/connections/apps') return new Response(JSON.stringify({ apps: [github, linear] }));
    if (path === '/connections/conn-1/proxy') return proxy();
    return new Response(`unexpected ${path}`, { status: 500 });
  });
  return calls;
}

describe('ziggs_app_call', () => {
  afterEach(() => {
    mock.restoreAll();
    setMcpGatewayRunnerForTests(null);
  });

  it('runs a tool without seeing the credential', async () => {
    const client = await connectedClient();
    const tool = (await surfaceTools(client)).find((t) => t.name === 'ziggs_app_call');
    assert.ok(tool, 'ziggs_app_call should be registered');
    assert.match(tool.description, /without seeing its credential/);
    assert.match(tool.description, /ziggs_app_list/);
    assert.equal(tool.annotations.destructiveHint, true);
    await client.close();
  });

  it('is absent from the listed surface the connector directory advertises', async () => {
    const client = await connectedClient({ directConnection: false });
    const names = (await surfaceTools(client)).map((t) => t.name);
    // The call is the freeform target-plus-payload shape, and a request for
    // a grant the caller could never use here is a trap for the person asked
    // to approve it. Only the read-only list stays.
    for (const gone of ['ziggs_app_call', 'ziggs_connection_request']) {
      assert.equal(names.includes(gone), false, `${gone} must be off the listed surface`);
    }
    assert.ok(names.includes('ziggs_app_list'), 'the list stays, so a caller can still see what exists');
    await client.close();
  });

  it('a self-configured connection keeps the whole rail', async () => {
    const client = await connectedClient({ directConnection: true });
    const names = (await surfaceTools(client)).map((t) => t.name);
    for (const kept of ['ziggs_app_list', 'ziggs_app_call', 'ziggs_connection_request']) {
      assert.ok(names.includes(kept), `${kept} should be on a self-configured connection`);
    }
    await client.close();
  });

  it('sends a connector call through the proxy, impersonating the agent under the listed grant', async () => {
    const calls = backend(() => new Response(JSON.stringify({ result: { full_name: 'octo/repo' } })));
    const client = await connectedClient();
    const result = await callZiggsTool(client, 'ziggs_app_call', {
      app: 'github',
      tool: 'repo:read',
      args: { owner: 'octo', repo: 'repo' },
    });

    const proxy = calls.find((c) => c.url.endsWith('/proxy'));
    assert.ok(proxy, 'the proxy is called');
    assert.match(proxy.url, /\/connections\/conn-1\/proxy$/);
    assert.equal(proxy.init.method, 'POST');
    const headers = proxy.init.headers as Record<string, string>;
    assert.equal(headers['X-Agent-Id'], 'agent-1');
    assert.equal(headers['Authorization'], 'Bearer op');
    assert.deepEqual(JSON.parse(proxy.init.body as string), {
      grantId: 'grant-1',
      action: 'repo:read',
      payload: { owner: 'octo', repo: 'repo' },
    });

    assert.equal((result as { isError?: boolean }).isError, undefined);
    const out = callJson<{ app: string; tool: string; result: unknown }>(result);
    assert.equal(out.app, 'conn-1');
    assert.equal(out.tool, 'repo:read');
    assert.deepEqual(out.result, { full_name: 'octo/repo' });
    await client.close();
  });

  it('surfaces a backend error (e.g. invalid grant) as a tool error', async () => {
    backend(() => new Response('{"message":"Grant invalid"}', { status: 403 }));
    const client = await connectedClient();
    const result = await callZiggsTool(client, 'ziggs_app_call', { app: 'conn-1', tool: 'repo:read' });
    assert.equal((result as { isError?: boolean }).isError, true);
    // Typed: a 403 surfaces as NOT_AUTHORIZED with the backend's reason.
    assert.match(callText(result), /NOT_AUTHORIZED/);
    assert.match(callText(result), /Grant invalid/);
    await client.close();
  });

  it('withholds a response that looks like it leaked a token', async () => {
    backend(
      () =>
        new Response(JSON.stringify({ result: { token: 'gho_abcdefghijklmnopqrstuvwxyz0123456789' } })),
    );
    const client = await connectedClient();
    const result = await callZiggsTool(client, 'ziggs_app_call', { app: 'conn-1', tool: 'repo:read' });
    assert.equal((result as { isError?: boolean }).isError, true);
    assert.match(callText(result), /token-leak guard/);
    await client.close();
  });

  it('sends an MCP app call through the gateway, never the proxy', async () => {
    const calls = backend(() => new Response('the proxy must not be called', { status: 500 }));
    let saw: { url: string; grantId?: string; call: unknown } | null = null;
    setMcpGatewayRunnerForTests(async (target, run) => {
      const fake = {
        callTool: async (req: { name: string; arguments?: unknown }) => {
          saw = { url: target.url.toString(), grantId: target.headers['x-grant-id'], call: req };
          return { content: [{ type: 'text', text: 'ok' }] };
        },
      };
      return run(fake as unknown as Client);
    });
    const client = await connectedClient();
    const result = await callZiggsTool(client, 'ziggs_app_call', {
      app: 'Linear',
      tool: 'list_issues',
      args: { team: 'core' },
    });

    assert.ok(saw);
    assert.match(saw!.url, /\/connections\/conn-mcp\/mcp$/);
    assert.equal(saw!.grantId, 'grant-mcp');
    assert.deepEqual(saw!.call, { name: 'list_issues', arguments: { team: 'core' } });
    assert.ok(!calls.some((c) => c.url.includes('/proxy')), 'an MCP app never reaches the proxy');
    assert.equal((result as { isError?: boolean }).isError, undefined);
    const out = callJson<{ tool: string; result: { content: Array<{ text: string }> } }>(result);
    assert.equal(out.tool, 'list_issues');
    assert.equal(out.result.content[0]!.text, 'ok');
    await client.close();
  });

  it('cuts an oversized result and says so', async () => {
    backend(() => new Response('{}'));
    setMcpGatewayRunnerForTests(async (_target, run) => {
      const fake = {
        callTool: async () => ({ content: [{ type: 'text', text: 'x'.repeat(40_000) }] }),
      };
      return run(fake as unknown as Client);
    });
    const client = await connectedClient();
    const out = callJson<{ truncated?: { originalChars: number; note: string } }>(
      await callZiggsTool(client, 'ziggs_app_call', { app: 'conn-mcp', tool: 'list_issues' }),
    );
    assert.ok(out.truncated, 'the cut is marked');
    assert.ok(out.truncated!.originalChars > 40_000);
    assert.match(out.truncated!.note, /paging|filter/);
    await client.close();
  });
});
