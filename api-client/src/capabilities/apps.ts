import { ToolOutcomeUnknownError } from "../appCallOutcome.js";
import {
  ConnectionsClient,
  type ConnectionApp,
} from "../http/ConnectionsClient.js";
import {
  type CapabilityDefinition,
  type CapabilityEnv,
  rethrowWithContext,
} from "./types.js";

/**
 * Two tools for every app shared with an agent, whatever is behind it.
 * An app is an MCP server or a connector built into Ziggs; the
 * agent should not have to know which, so `app_list` says what it has and
 * `app_call` routes by the app's kind: an MCP server through the gateway, a
 * connector through the proxy. Both check the grant on every call, which is
 * all that decides use. Neither needs a task. A third, `app_request`, asks a
 * person for an app the agent lacks.
 */

function client(env: CapabilityEnv): ConnectionsClient {
  const { operatorKey, agentId } = env.creds;
  if (!operatorKey) throw new Error("operatorKey missing from tool context");
  return new ConnectionsClient(operatorKey, agentId, env.baseUrl);
}

function gateway(env: CapabilityEnv): NonNullable<CapabilityEnv["mcpGateway"]> {
  if (!env.mcpGateway) {
    throw new Error(
      "This surface cannot reach MCP apps. Use a connector app, or run where MCP apps are available.",
    );
  }
  return env.mcpGateway;
}

/** The app named, from this agent's own list; a clear refusal otherwise. */
async function appNamed(env: CapabilityEnv, app: unknown): Promise<ConnectionApp> {
  if (typeof app !== "string" || !app.trim()) throw new Error("app is required");
  const apps = await client(env).listApps();
  const wanted = app.trim();
  const byId = apps.find((a) => a.app === wanted);
  if (byId) return byId;
  const byName = apps.filter((a) => a.name.toLowerCase() === wanted.toLowerCase());
  // Two apps can share a name (two GitHub accounts): naming one is then a
  // guess, and a guess reads the wrong account and reports it as fact.
  if (byName.length > 1) {
    throw new Error(
      `${byName.length} apps are named "${wanted}". Name one by its id: ${byName
        .map((a) => `${a.app} (given by ${a.givenBy.name ?? "someone"})`)
        .join(", ")}.`,
    );
  }
  if (byName[0]) return byName[0];
  throw new Error(
    apps.length
      ? `No app "${wanted}" is shared with you. You have: ${apps
          .map((a) => `${a.name} (${a.app})`)
          .join(", ")}.`
      : "No app is shared with you. Ask its owner to put it in a brain you are in, or to share it with you.",
  );
}

/**
 * How much of one MCP result a wake carries. A remote server hands back the
 * upstream payload verbatim, sized for programs (GitHub's list_pull_requests
 * answered ~150,000 characters); past the runtime's limit the result is
 * spilled where a hosted agent cannot read it. A bounded answer with a marker
 * beats an unreadable one.
 */
export const MAX_MCP_RESULT_CHARS = 24_000;

/** Tool schemas are read once and a half schema looks whole, so a larger cap. */
export const MAX_MCP_TOOLS_LIST_CHARS = 60_000;

const TRUNCATION_ADVICE =
  "Narrow the call instead of repeating it: most servers take paging (perPage/page) " +
  "or filter arguments, and a named target usually has a narrower tool than a list.";

/**
 * Bound one MCP result, saying plainly what was cut. Text blocks are cut one
 * by one rather than slicing the JSON, which would hand the model invalid
 * JSON it then reports as a broken server.
 */
export function boundMcpResult(
  result: unknown,
  max: number = MAX_MCP_RESULT_CHARS,
): { result: unknown; truncated?: Record<string, unknown> } {
  const whole = JSON.stringify(result) ?? "";
  if (whole.length <= max) return { result };

  const content = (result as { content?: unknown })?.content;
  if (!Array.isArray(content)) {
    return {
      result: { text: whole.slice(0, max) },
      truncated: {
        originalChars: whole.length,
        keptChars: max,
        note: `Result was ${whole.length} characters and is cut to ${max}. ${TRUNCATION_ADVICE}`,
      },
    };
  }

  const kept: unknown[] = [];
  let used = 0;
  let dropped = 0;
  for (const block of content) {
    const text = (block as { text?: unknown })?.text;
    if (typeof text !== "string") {
      const size = (JSON.stringify(block) ?? "").length;
      if (used + size > max) {
        dropped += 1;
        continue;
      }
      used += size;
      kept.push(block);
      continue;
    }
    const room = max - used;
    if (room <= 0) {
      dropped += 1;
      continue;
    }
    if (text.length <= room) {
      used += text.length;
      kept.push(block);
      continue;
    }
    kept.push({
      ...(block as Record<string, unknown>),
      text: `${text.slice(0, room)}\n\n[…cut here: this block was ${text.length} characters]`,
    });
    used = max;
  }

  return {
    result: { ...(result as Record<string, unknown>), content: kept },
    truncated: {
      originalChars: whole.length,
      keptChars: used,
      droppedBlocks: dropped,
      note: `Result was ${whole.length} characters, over the ${max}-character limit, so it is cut. What you have is the beginning, not the whole answer — do not report it as complete. ${TRUNCATION_ADVICE}`,
    },
  };
}

const INSPECT_ONLY =
  "This connection can only inspect apps. It has no tool to run an action here; list what you need and ask a worker that can call the app, or connect with a key that includes the call tool.";

const INPUTS_FIRST = 'Pass tools:["<action>"] for what an action takes before giving it arguments.';

export const appListCapability: CapabilityDefinition = {
  key: "app_list",
  names: { sdk: "app_list", mcp: "ziggs_app_list" },
  title: "List your apps",
  descriptions: {
    sdk:
      "List the apps shared with you: put in a brain you are in, or given to you directly. " +
      "Each row is the app's name, whether it is an MCP server or a built-in connector, who gave it, its limits (allowed tools, end date), and a short summary of what you can check or do when the server has one. " +
      "Name one app to see its tools or actions in full. Pass tools:[\"<name>\"] for those tools' full parameters before calling one with arguments. " +
      "The grant is all that decides; no task is needed.",
  },
  annotation: "read-only",
  params: {
    app: {
      type: "string",
      description: "An app's id or name, for its tools.",
    },
    // Undescribed on purpose: the tool's description says what it does, and
    // the listed door's whole tool list has a budget.
    tools: {
      type: "array",
      items: { type: "string" },
    },
  },
  needsAgentId: true,
  handler: async (args, env) => {
    try {
      if (args["app"] === undefined || args["app"] === null || args["app"] === "") {
        return { apps: await client(env).listApps() };
      }
      const app = await appNamed(env, args["app"]);
      const canCall = env.appCallAvailable !== false;
      const callName = env.surface === "mcp" ? "ziggs_app_call" : "app_call";
      const wanted = (args["tools"] as unknown[] | undefined)?.filter(
        (n): n is string => typeof n === "string" && n.length > 0,
      );
      if (app.kind === "connector" && wanted?.length) {
        const { actions: tools, notFound } = await client(env).describeAppActions(app.app, wanted);
        const { actions: _names, ...row } = app;
        const bounded = boundMcpResult({ tools }, MAX_MCP_TOOLS_LIST_CHARS);
        return {
          ...row,
          ...(bounded.result as { tools?: unknown }),
          ...(bounded.truncated ? { truncated: bounded.truncated } : {}),
          ...(notFound.length ? { notFound } : {}),
          ...(canCall ? {} : { note: INSPECT_ONLY }),
        };
      }
      if (app.kind === "connector") {
        // Held-app list already carries grant-filtered action names.
        // Do not open GET /connections/providers inside selected work.
        const actions =
          app.actions ??
          (app.allowed?.length ? app.allowed : []);
        return {
          ...app,
          actions,
          note: canCall
            ? `Call one with ${callName}: {app, tool: "<action>", args: {...}}. ${INPUTS_FIRST}`
            : `${INSPECT_ONLY} ${INPUTS_FIRST}`,
        };
      }
      const rows = await gateway(env).listTools(app.app, app.grantId);
      const picked = wanted?.length ? rows.filter((t) => wanted.includes(t.name)) : rows;
      const tools = picked.map((t) => ({
        name: t.name,
        description: t.description ?? null,
        ...(t.annotations ? { annotations: t.annotations } : {}),
        ...(wanted?.length ? { inputSchema: t.inputSchema ?? null } : {}),
      }));
      const bounded = boundMcpResult({ tools }, MAX_MCP_TOOLS_LIST_CHARS);
      const missing = wanted?.filter((n) => !tools.some((t) => t.name === n)) ?? [];
      return {
        ...app,
        ...(bounded.result as { tools?: unknown }),
        ...(bounded.truncated ? { truncated: bounded.truncated } : {}),
        ...(missing.length ? { notFound: missing } : {}),
        ...(wanted?.length
          ? {}
          : {
              note: canCall
                ? 'Names and descriptions only. Pass tools:["<tool>"] for its parameters before calling it with arguments: a parameter the server does not declare is usually ignored, and the empty result reads as real emptiness.'
                : "Names and descriptions only. This connection can only inspect apps; it has no tool to call one. Pass tools:[\"<tool>\"] for parameters when you need the schema, and ask a worker that can run the app if work must happen.",
            }),
      };
    } catch (e) {
      rethrowWithContext(e, "App list failed");
    }
  },
};

export const appCallCapability: CapabilityDefinition = {
  key: "app_call",
  names: { sdk: "app_call", mcp: "ziggs_app_call" },
  title: "Use an app shared with you",
  descriptions: {
    sdk:
      "Run one tool of an app shared with you, without seeing its credential: an MCP server's tool, or a built-in connector's action. " +
      "Name the app (id or name from app_list), the tool, and its args. Ziggs routes it and checks your grant on every call; no task is needed. " +
      "Results are bounded: a payload over the limit comes back cut with a `truncated` field, so pass the app's paging or filter arguments rather than repeating the call.",
  },
  annotation: "destructive",
  params: {
    app: {
      type: "string",
      required: true,
      description: "The app's id or name, from app_list.",
    },
    tool: {
      type: "string",
      required: true,
      description: "The tool (MCP) or action (connector) to run, from app_list with this app.",
    },
    args: {
      type: "object",
      description: "Arguments for that tool, as the app defines them.",
    },
  },
  needsAgentId: true,
  handler: async (args, env) => {
    const tool = args["tool"];
    if (typeof tool !== "string" || !tool.trim()) throw new Error("tool is required");
    const callArgs = (args["args"] as Record<string, unknown> | undefined) ?? {};
    try {
      const app = await appNamed(env, args["app"]);
      if (app.kind === "connector") {
        const result = await client(env).proxy({
          connectionId: app.app,
          grantId: app.grantId,
          action: tool,
          payload: callArgs,
        });
        const bounded = boundMcpResult(result);
        return {
          app: app.app,
          name: app.name,
          tool,
          result: bounded.result,
          ...(bounded.truncated ? { truncated: bounded.truncated } : {}),
        };
      }
      const raw = await gateway(env).callTool(app.app, app.grantId, tool, callArgs);
      const bounded = boundMcpResult(raw);
      return {
        app: app.app,
        name: app.name,
        tool,
        result: bounded.result,
        ...(bounded.truncated ? { truncated: bounded.truncated } : {}),
      };
    } catch (e) {
      // Not a failure: the agent must not read it as one and send it again.
      if (e instanceof ToolOutcomeUnknownError) throw e;
      rethrowWithContext(e, "App call failed");
    }
  },
};

export const appRequestCapability: CapabilityDefinition = {
  key: "app_request",
  names: { sdk: "app_request", mcp: "ziggs_app_request" },
  title: "Ask someone for an app",
  descriptions: {
    sdk:
      "Ask a person to connect an app (an MCP server) and share the listed tools with you. " +
      "Name who to ask in recipientId: your work brief offers them for this wake — workBrief.actingFor.customer.id (the customer of the hire you are working in, for their own accounts and resources) or workBrief.actingFor.operator.id (your operator, for tools you bring). Anyone else is refused, and the refusal lists who you can ask. " +
      "Creates an app request for the explicit message, task or agreement context. Task/agreement context must match the selected execution. The answer names its recipient and inbox approval location. " +
      "On approval the app is connected (browser OAuth if needed) and shared with you; it then shows in app_list, and app_call runs its tools.",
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
          : "An app request card is open.";
      const canCall = env.appCallAvailable !== false;
      const listName = env.surface === "mcp" ? "ziggs_app_list" : "app_list";
      const callName = env.surface === "mcp" ? "ziggs_app_call" : "app_call";
      return {
        ok: true,
        ...result,
        note:
          env.surface === "mcp"
            ? `${sent} Tell that person now (pull-only MCP has no push). ` +
              (canCall
                ? `Once approved, the app shows in ${listName} and ${callName} runs its tools.`
                : `Once approved, the app shows in ${listName}. This connection can only inspect it; a worker with the call tool runs its tools.`)
            : `${sent} Tell that person; only they can approve it. ` +
              (canCall
                ? `Once approved, the app shows in ${listName} and ${callName} runs its tools.`
                : `Once approved, the app shows in ${listName}. This connection can only inspect it; a worker with the call tool runs its tools.`),
      };
    } catch (e) {
      rethrowWithContext(e, "App request failed");
    }
  },
};

export const APP_CAPABILITIES: CapabilityDefinition[] = [
  appListCapability,
  appCallCapability,
  appRequestCapability,
];
