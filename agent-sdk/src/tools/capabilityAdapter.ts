import { defineTool, type ToolDefinition } from './defineTool.js';
import { laneFromToolContext } from './toolCreds.js';
import {
  currentWorkExecution,
  prepareWorkExecution,
  runWorkExecution,
  withWorkExecution,
  type CapabilityDefinition,
  type CapabilityEnv,
} from '@ziggs-ai/api-client';
import { forgetTaken, isTaken } from '../runtime/takenAgreements.js';
import { resolveBackendUrl } from '../shared/backendUrl.js';
import { mcpGatewayDoor } from '../platform/tools/tier2/mcpConnectionTools.js';

type Ctx = Record<string, unknown>;

/**
 * the SDK surface adapter for shared capability definitions
 * (api-client `capabilities/`). One capability (schema + handler + guidance)
 * becomes a defineTool ToolDefinition: the neutral param DSL feeds defineTool's
 * JSON-schema converter unchanged, and the handler runs with creds pulled from
 * tool context plus the SDK runner's base-URL overrides.
 */
export function toolFromCapability(cap: CapabilityDefinition): ToolDefinition {
  return defineTool(
    cap.names.sdk,
    cap.params as Record<string, unknown>,
    async (args, ctx) => {
      const operatorKey = (ctx as Ctx)?.['operatorKey'] as string | undefined;
      const agentId = (ctx as Ctx)?.['agentId'] as string | undefined;
      // The lane the wake is running in was already threaded to this exact
      // point by the shared executor (`sessionId: effect.sessionId` in
      // executeToolWithSideEffects). `laneFromToolContext` is the one reader
      // for it, which makes the fence brain-agnostic by construction — the
      // Claude brain, the FSM brain and hand-written tools all claim the same
      // lane instead of each author remembering to. A capability may run
      // without an agent id (`needsAgentId: false`), which is why this builds
      // the creds itself rather than calling `credsFromToolContext`.
      const laneId = laneFromToolContext(ctx as Ctx);
      if (!operatorKey) throw new Error('operatorKey missing from tool context');
      if (cap.needsAgentId && !agentId) throw new Error('agentId missing from tool context');
      const env: CapabilityEnv = {
        creds: {
          operatorKey,
          ...(agentId ? { agentId } : {}),
          ...(laneId ? { laneId } : {}),
        },
        baseUrl: resolveBackendUrl(),
        webUrl: process.env.ZIGGS_WEB_URL,
        surface: 'sdk',
        // An app that is an MCP server is reached through this SDK's own
        // gateway client; nothing connects unless the capability uses it.
        mcpGateway: mcpGatewayDoor(ctx as Ctx, cap.names.sdk),
        serviceAgreementId: typeof (ctx as Ctx).serviceAgreementId === 'string' ? (ctx as Ctx).serviceAgreementId as string : undefined,
      };
      const crossing = cap.key === 'message_send' && agentId ? firstSendUnder(agentId, args) : null;
      if (crossing && agentId) {
        // Admission happens outside the current run; the send then runs in the
        // taken agreement's execution, whose readers are its two sides.
        const context = await withWorkExecution(undefined, () =>
          prepareWorkExecution({ kind: 'agreement', id: crossing }, operatorKey, agentId, env.baseUrl),
        );
        const result = await runWorkExecution(context, operatorKey, () => cap.handler(args, env) as Promise<unknown>, env.baseUrl);
        forgetTaken(agentId, crossing);
        return result;
      }
      return cap.handler(args, env);
    },
    { description: cap.descriptions.sdk, ...(cap.sdkOptions ?? {}) },
  );
}

export function toolsFromCapabilities(caps: CapabilityDefinition[]): ToolDefinition[] {
  return caps.map(toolFromCapability);
}

/**
 * The agreement a send should cross into, or null: only the first message
 * under an agreement this agent just took, named as the send's mandate, and
 * only when the run it is called from is not already that agreement's.
 */
function firstSendUnder(agentId: string, args: Record<string, unknown>): string | null {
  const command = args.command as { mandate?: { agreementId?: unknown } } | undefined;
  const id = command?.mandate?.agreementId;
  if (typeof id !== 'string' || !isTaken(agentId, id)) return null;
  const current = currentWorkExecution();
  if (!current || current.agreementId === id) {
    forgetTaken(agentId, id);
    return null;
  }
  return id;
}
