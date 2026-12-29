import { assistantRequestHeaders, decodeOperatorKeyClaims } from '@ziggs-ai/api-client';
/**
 * This surface's door to an app that is an MCP server, lent to
 * ziggs_app_list and ziggs_app_call (`POST /connections/:id/mcp`). The
 * gateway injects the owner's token upstream and checks the grant on every
 * frame.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {
  getBackendUrl,
  sendAppCallOnce,
  type Creds,
  type McpGatewayDoor,
} from '@ziggs-ai/api-client';

export function resolveMcpGatewayTarget(opts: {
  connectionId: string;
  grantId: string;
  operatorKey: string;
  agentId: string;
  baseUrl?: string;
}): { url: URL; headers: Record<string, string> } {
  if (!opts.connectionId) throw new Error('connectionId is required');
  if (!opts.grantId) throw new Error('grantId is required');
  if (!opts.operatorKey) throw new Error('operatorKey is required');
  if (!opts.agentId && !decodeOperatorKeyClaims(opts.operatorKey)?.connectionClientId) throw new Error('agentId is required');
  const baseUrl = (opts.baseUrl || getBackendUrl()).replace(/\/$/, '');
  return {
    url: new URL(
      `${baseUrl}/connections/${encodeURIComponent(opts.connectionId)}/mcp`,
    ),
    headers: {
      authorization: `Bearer ${opts.operatorKey}`,
      ...assistantRequestHeaders(),
      'x-agent-id': opts.agentId,
      'x-grant-id': opts.grantId,
    },
  };
}

/** Test seam — production always uses the StreamableHTTP client below. */
export type McpGatewayRunner = <T>(
  target: { url: URL; headers: Record<string, string> },
  run: (client: Client) => Promise<T>,
) => Promise<T>;

const defaultRunner: McpGatewayRunner = async (target, run) => {
  const transport = new StreamableHTTPClientTransport(target.url, {
    requestInit: { headers: target.headers },
  });
  const client = new Client({ name: 'ziggs-mcp', version: '1.0.0' });
  try {
    await client.connect(transport);
    return await run(client);
  } finally {
    await client.close().catch(() => undefined);
  }
};

let gatewayRunner: McpGatewayRunner = defaultRunner;

/** @internal tests only */
export function setMcpGatewayRunnerForTests(runner: McpGatewayRunner | null): void {
  gatewayRunner = runner ?? defaultRunner;
}

export async function withMcpGatewayClient<T>(
  creds: Creds,
  connectionId: string,
  grantId: string,
  run: (client: Client) => Promise<T>,
): Promise<T> {
  if (!creds.operatorKey || (!creds.agentId && !decodeOperatorKeyClaims(creds.operatorKey)?.connectionClientId)) {
    throw new Error('operatorKey and agentId are required');
  }
  const target = resolveMcpGatewayTarget({
    connectionId,
    grantId,
    operatorKey: creds.operatorKey,
    agentId: creds.agentId,
  });
  return gatewayRunner(target, run);
}

/** The gateway door for these creds. Nothing connects until it is used. */
export function mcpGatewayDoor(creds: Creds): McpGatewayDoor {
  return {
    listTools: (connectionId, grantId) =>
      withMcpGatewayClient(creds, connectionId, grantId, async (c) =>
        ((await c.listTools()).tools ?? []).map((tool) => ({
          name: tool.name,
          description: tool.description ?? null,
          inputSchema: tool.inputSchema ?? null,
          ...(tool.annotations ? { annotations: tool.annotations } : {}),
        })),
      ),
    callTool: (connectionId, grantId, name, args) =>
      withMcpGatewayClient(creds, connectionId, grantId, (c) =>
        sendAppCallOnce(name, () => c.callTool({ name, arguments: args })),
      ),
  };
}
