import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPError } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js';
import { ToolOutcomeUnknownError } from '../tools/ToolOutcomeUnknownError.js';
import { ZiggsGatewayError } from './ZiggsGatewayError.js';

export type McpContent = { type: string; text?: string };
export type McpToolResult = { isError?: boolean; content: McpContent[] };

const MAY_HAVE_HAPPENED =
  'No clear answer came back, so the change may have happened or may still take effect. ' +
  'It was not sent again. Check in the app before you send it again.';

/** The gateway's own word that the app never gave it a clear answer. */
function gatewaySaysUnknown(error: McpError): boolean {
  return (error.data as { outcome?: unknown } | undefined)?.outcome === 'unknown';
}

/**
 * Whether an error thrown by a sent call is an answer to it. Everything not
 * recognised here leaves open that the app did what it was asked.
 */
function isAnswer(error: unknown): boolean {
  if (error instanceof ZiggsGatewayError) return true;
  if (error instanceof McpError)
    return (
      error.code !== ErrorCode.RequestTimeout &&
      error.code !== ErrorCode.ConnectionClosed &&
      !gatewaySaysUnknown(error)
    );
  if (error instanceof StreamableHTTPError) {
    const status = error.code ?? 0;
    return status >= 400 && status < 500 && status !== 408;
  }
  return false;
}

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
  try {
    return (await client.callTool({ name, arguments: args }, undefined, options)) as McpToolResult;
  } catch (error) {
    if (isAnswer(error)) throw error;
    const detail = error instanceof McpError && gatewaySaysUnknown(error)
      ? error.message.replace(/^MCP error -?\d+: /, '')
      : MAY_HAVE_HAPPENED;
    throw new ToolOutcomeUnknownError(name, detail, { cause: error });
  }
}
