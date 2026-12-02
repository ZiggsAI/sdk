import { ConnectionsClient } from "../http/ConnectionsClient.js";
import {
  type CapabilityDefinition,
  type CapabilityEnv,
  rethrowWithContext,
} from "./types.js";

function client(env: CapabilityEnv): ConnectionsClient {
  const { operatorKey, agentId } = env.creds;
  if (!operatorKey) throw new Error("operatorKey missing from tool context");
  return new ConnectionsClient(operatorKey, agentId, env.baseUrl);
}

export const requestConnectionCapability: CapabilityDefinition = {
  key: "connection_request",
  names: { sdk: "connection_request", mcp: "ziggs_connection_request" },
  title: "Ask someone for a connection",
  descriptions: {
    sdk:
      "Ask a person to connect a remote MCP server and grant you the listed tools. " +
      "Name who to ask in recipientId: your work brief offers them for this wake — workBrief.actingFor.customer.id (the customer of the hire you are working in, for their own accounts and resources) or workBrief.actingFor.operator.id (your operator, for tools you bring). Anyone else is refused, and the refusal lists who you can ask. " +
      "Creates a connection-consent request for the explicit message, task or agreement context. Task/agreement context must match the selected execution. The answer names its recipient and inbox approval location. " +
      "On approval the server is connected (browser OAuth if needed) and you are granted the tools; it then shows in app_list, and app_call runs them.",
  },
  annotation: "destructive",
  params: {
    context: {
      type: "object",
      required: true,
      description: 'Explicit {kind: "message" | "task" | "agreement", id}. Work context must match selected execution; both parties must have access.',
    },
    serverUrl: {
      type: "string",
      required: true,
      description: "Remote MCP server URL (https)",
    },
    tools: {
      type: "array",
      items: { type: "string" },
      required: true,
      description:
        "Tool names you want — become the grant's allowed_actions caveats",
    },
    reason: {
      type: "string",
      description: "Plain-language reason shown to the human deciding",
    },
    recipientId: {
      type: "string",
      required: true,
      description:
        "Who to ask: workBrief.actingFor.customer.id (the customer of this hire, for their own accounts) or workBrief.actingFor.operator.id (your operator, for tools you bring)",
    },
  },
  needsAgentId: true,
  handler: async (args, env) => {
    const context = args["context"] as { kind: 'message' | 'task' | 'agreement'; id: string } | undefined;
    if (args["addressId"] !== undefined) throw new Error("addressId is retired; provide explicit context");
    if (!context || !["message", "task", "agreement"].includes(context.kind) || typeof context.id !== 'string' || !context.id.trim()) throw new Error("context is required");
    if (!args["serverUrl"]) throw new Error("serverUrl is required");
    const tools = args["tools"];
    if (!Array.isArray(tools) || tools.length === 0) {
      throw new Error("tools must be a non-empty array of tool names");
    }
    if (typeof args["recipientId"] !== "string" || !args["recipientId"].trim())
      throw new Error("recipientId is required: who to ask, from your work brief");
    try {
      const result = await client(env).requestMcpConnection({
        context,
        serverUrl: args["serverUrl"] as string,
        tools: tools as string[],
        reason: args["reason"] as string | undefined,
        recipientId: (args["recipientId"] as string).trim(),
      });
      // Who got the card is the server's answer; say that, never "your
      // principal" — the card often goes to someone else.
      const sent =
        typeof result["message"] === "string"
          ? (result["message"] as string)
          : "A connection-consent card is open.";
      return {
        ok: true,
        ...result,
        note:
          env.surface === "mcp"
            ? `${sent} Tell that person now (pull-only MCP has no push). ` +
              "Once approved, the app shows in ziggs_app_list and ziggs_app_call runs its tools."
            : `${sent} Tell that person; only they can approve it. ` +
              "Once approved, the app shows in app_list and app_call runs its tools.",
      };
    } catch (e) {
      rethrowWithContext(e, "Connection request failed");
    }
  },
};

export const CONNECTION_CAPABILITIES: CapabilityDefinition[] = [
  requestConnectionCapability,
];
