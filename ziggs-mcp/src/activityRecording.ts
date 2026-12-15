import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { ArtifactsClient, type Creds } from '@ziggs-ai/api-client';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

const credentials = new WeakMap<object, Creds>();
const execution = new AsyncLocalStorage<{ id?: string; bucketId?: string }>();
const EXCLUDED = new Set(['ziggs_activity_report', 'ziggs_tools', 'ziggs_tool_read', 'ziggs_tool_write']);

export function installActivityRecording(server: object, creds: Creds): void {
  credentials.set(server, creds);
}
export function withActivityExecution<T>(id: string | undefined, bucketId: string | undefined, run: () => T): T {
  return execution.run({ id, bucketId }, run);
}
export function activityExecution(): string | undefined { return execution.getStore()?.id; }
export function activityBucket(): string | undefined { return execution.getStore()?.bucketId; }

/** Keep a trace within the artifact limit; large bodies remain in their source. */
export function activityPreview(value: unknown): unknown {
  if (value === undefined) return undefined;
  const json = JSON.stringify(value);
  return json.length <= 8000 ? value : `${json.slice(0, 8000)}… [truncated]`;
}

/** Called inside workspace routing and execution scope. No account-wide fan-out. */
export async function recordMcpCall(
  server: object,
  name: string,
  input: unknown,
  run: () => Promise<CallToolResult>,
): Promise<CallToolResult> {
  const creds = credentials.get(server);
  // Unassigned calls have no work boundary. Never infer one from recent calls.
  // Assigned work records whether or not it sits in a brain: a missing bucket
  // is not a reason to drop the row.
  if (!creds || !activityExecution() || EXCLUDED.has(name)) return run();
  const started = Date.now();
  let result: CallToolResult;
  try {
    result = await run();
  } catch (error) {
    // Keep the original failure; this trace is only a best-effort observation.
    await record(true, error instanceof Error ? error.message : String(error)).catch(() => undefined);
    throw error;
  }
  try {
    await record(result.isError === true, result);
  } catch {
    // A successful business action must not look failed and invite a duplicate.
    return { ...result, content: [...result.content, {
      type: 'text', text: 'Activity recording failed. The tool result above is unchanged; do not repeat the action just to record it.',
    }] };
  }
  return result;

  async function record(failed: boolean, output: unknown): Promise<void> {
    const phase = failed ? 'error' : 'completed';
    await new ArtifactsClient(creds!.operatorKey, creds!.agentId).writeStrict({
      contentType: 'operation', visibility: 'agent-private',
      ...(activityBucket() ? { bucketId: activityBucket() } : {}),
      idempotencyKey: `mcp-call:${randomUUID()}`,
      text: `operation_${phase}:${JSON.stringify({
        tool: name, source: 'mcp-observed', durationMs: Date.now() - started,
        args: activityPreview(input),
        ...(failed ? { error: activityPreview(output) } : { result: activityPreview(output) }),
      })}`,
    }, { signal: AbortSignal.timeout(2000) });
  }
}
