import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { sendAppCallOnce } from '@ziggs-ai/api-client';

export type McpContent = { type: string; text?: string };
export type McpToolResult = { isError?: boolean; content: McpContent[] };

/**
 * Send one tool call, once. Any tool may change data, whatever its name or
 * hints say, so a lost answer is reported as unknown and never retried here.
 */
export async function callMcpToolOnce(
  client: Pick<Client, 'callTool'>,
  name: string,
  args: Record<string, unknown>,
  options: { timeout?: number } = {},
): Promise<McpToolResult> {
  return sendAppCallOnce(
    name,
    async () => (await client.callTool({ name, arguments: args }, undefined, options)) as McpToolResult,
  );
}
