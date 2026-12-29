import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { McpGatewayDoor } from '@ziggs-ai/api-client';
import { callMcpToolOnce } from '../../../mcp/callMcpToolOnce.js';
import { credsFromToolContext } from '../../../tools/toolCreds.js';

export {
  boundMcpResult,
  MAX_MCP_RESULT_CHARS,
  MAX_MCP_TOOLS_LIST_CHARS,
} from '@ziggs-ai/api-client';

type Ctx = Record<string, unknown>;

/**
 * This surface's door to an app that is an MCP server, lent to `app_list` and
 * `app_call` (api-client speaks no MCP itself).
 *
 * `connection_proxy` could never do this: it resolves a NAMED connector from
 * `connection.provider`, and a remote MCP server is stored as `provider: 'mcp'`,
 * which no connector matches. The gateway (`POST /connections/:id/mcp`) is the
 * door; it injects the owner's token upstream and checks the grant on every
 * frame. The transport, headers and handshake are the ones `createMcpAgent`'s
 * `ziggs` transport uses, so a change to the gateway contract lands once.
 */
async function withClient<T>(
  ctx: Ctx,
  toolName: string,
  connectionId: string,
  grantId: string,
  run: (client: Client) => Promise<T>,
): Promise<T> {
  /**
   * The lane comes from `credsFromToolContext`, the same reader every other
   * tool uses. Read off a field of its own (`ctx.laneId`), this door sent no
   * lane at all: the executor states the lane as `sessionId`.
   */
  const creds = credsFromToolContext(ctx, toolName);
  // Loaded on use: every capability tool lends this door, and a static import
  // of createMcpAgent would load the whole agent before the tool lists exist.
  const { resolveZiggsGatewayTarget } = await import('../../../mcp/createMcpAgent.js');
  const target = resolveZiggsGatewayTarget(
    {
      type: 'ziggs',
      connectionId,
      grantId,
      operatorKey: creds.operatorKey,
      agentId: creds.agentId,
    },
    {
      agentId: creds.agentId,
      laneId: creds.laneId,
    },
  );
  const transport = new StreamableHTTPClientTransport(target.url, {
    requestInit: { headers: target.headers },
  });
  const client = new Client({ name: 'ziggs-agent-sdk', version: '1.0.0' });
  try {
    await client.connect(transport);
    return await run(client);
  } finally {
    // A leaked session holds an upstream connection open on the gateway.
    await client.close().catch(() => {});
  }
}

/** The gateway door for one tool call's context. Nothing connects until it is used. */
export function mcpGatewayDoor(ctx: Ctx, toolName: string): McpGatewayDoor {
  return {
    listTools: (connectionId, grantId) =>
      withClient(ctx, toolName, connectionId, grantId, async (c) =>
        ((await c.listTools()).tools ?? []).map((tool) => ({
          name: tool.name,
          description: tool.description ?? null,
          inputSchema: tool.inputSchema ?? null,
          ...(tool.annotations ? { annotations: tool.annotations } : {}),
        })),
      ),
    callTool: (connectionId, grantId, name, args) =>
      withClient(ctx, toolName, connectionId, grantId, (c) =>
        callMcpToolOnce(c, name, args),
      ),
  };
}
