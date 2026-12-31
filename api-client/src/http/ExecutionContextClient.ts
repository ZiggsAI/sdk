import type { ActionRef, WorkExecutionContext } from '@ziggs-ai/contracts';
import { getBackendUrl } from '../utils/urlUtils.js';
import { buildOperatorHeaders, currentWorkExecution, withWorkExecution, withoutExecution } from './operatorHeaders.js';
import { throwApiError } from '../shared/apiError.js';

/** Fail closed before resuming model state, including timers and recorded wakes. */
export async function validateWorkExecution(context: WorkExecutionContext, operatorKey: string, baseUrl = getBackendUrl()): Promise<void> {
  await withWorkExecution(context, async () => {
    const response = await fetch(`${baseUrl}/execution/context`, {
      headers: buildOperatorHeaders(operatorKey, context.actorId),
    });
    const text = await response.text();
    if (!response.ok) throwApiError(response, text, 'Execution context is no longer valid');
    const body = JSON.parse(text) as WorkExecutionContext;
    if (body.contextId !== context.contextId) throw new Error('Execution preflight returned a different context');
  });
}

/** Explicit admission, outside an existing execution. Never retries a refused context. */
export async function prepareWorkExecution(action: ActionRef, operatorKey: string, agentId: string, baseUrl = getBackendUrl()): Promise<WorkExecutionContext> {
  const response = await fetch(`${baseUrl}/execution/prepare`, {
    method: 'POST', headers: { ...buildOperatorHeaders(operatorKey, agentId), 'content-type': 'application/json' },
    body: JSON.stringify(action),
  });
  const text = await response.text();
  if (!response.ok) throwApiError(response, text, 'Action execution is unavailable');
  const context = JSON.parse(text) as WorkExecutionContext;
  if (!context.contextId || context.actorId !== agentId) throw new Error('Invalid action execution response');
  return context;
}

const RENEW_MS = 20_000;
type Worker = { operatorKey: string; agentId: string; baseUrl: string };

async function attemptCall(operation: 'claim' | 'renew' | 'finish', selected: WorkExecutionContext, worker: Worker): Promise<unknown> {
  return withWorkExecution(selected, async () => {
    const finish = operation === 'finish';
    const headers = buildOperatorHeaders(worker.operatorKey, worker.agentId);
    const response = await fetch(`${worker.baseUrl}/execution/attempt`, { method: 'POST',
      headers: { ...(finish ? withoutExecution(headers) : headers), 'content-type': 'application/json' },
      body: JSON.stringify({ operation, ...(finish ? { contextId: selected.contextId, attemptId: selected.attemptId } : {}) }) });
    const text = await response.text();
    if (!response.ok) throwApiError(response, text, 'Execution attempt refused');
    return JSON.parse(text);
  });
}

async function claimAttempt(context: WorkExecutionContext, worker: Worker): Promise<WorkExecutionContext> {
  const attempt = await attemptCall('claim', { ...context, attemptId: undefined }, worker) as WorkExecutionContext;
  if (attempt.contextId !== context.contextId || !attempt.attemptId) throw new Error('Invalid execution attempt response');
  return attempt;
}

/** Work with no action of its own has no attempt to take, and Ziggs asks for none. */
async function claimIfAny(contextId: string, worker: Worker): Promise<WorkExecutionContext> {
  const selected = { contextId } as WorkExecutionContext;
  try {
    return await claimAttempt(selected, worker);
  } catch (refused) {
    const context = await withWorkExecution(selected, async () => {
      const response = await fetch(`${worker.baseUrl}/execution/context`, { headers: buildOperatorHeaders(worker.operatorKey, worker.agentId) });
      return response.ok ? await response.json() as WorkExecutionContext : undefined;
    }).catch(() => undefined);
    if (context?.contextId === contextId && !context.action) return selected;
    throw refused;
  }
}

type Held = { attempt: Promise<WorkExecutionContext>; users: number; timer?: ReturnType<typeof setInterval>; closing?: Promise<void> };
/** Attempts this process holds right now. Calls for the same work at the same time share one. */
const held = new Map<string, Held>();

/**
 * Run one call for work the caller selected by its execution id. A caller that
 * already holds the attempt for exactly that work keeps it. Any other claims
 * one, renews it while the call runs, and gives it back.
 *
 * A refused claim throws before `run` starts, so nothing was sent. A renewal
 * that fails is not raised here: Ziggs checks the attempt on every request and
 * refuses the ones a lost attempt can no longer make.
 */
export async function withWorkAttempt<T>(contextId: string, operatorKey: string, agentId: string, run: () => Promise<T>, baseUrl = getBackendUrl()): Promise<T> {
  const current = currentWorkExecution();
  if (current?.contextId === contextId && current.attemptId) return run();
  const worker = { operatorKey, agentId, baseUrl };
  const key = JSON.stringify([baseUrl, operatorKey, agentId, contextId]);
  while (held.get(key)?.closing) await held.get(key)!.closing;
  let mine = held.get(key);
  if (!mine) {
    mine = { users: 0, attempt: claimIfAny(contextId, worker) };
    held.set(key, mine);
  }
  mine.users++;
  let attempt: WorkExecutionContext | undefined;
  try {
    const claimed = attempt = await mine.attempt;
    if (claimed.attemptId && !mine.timer) {
      mine.timer = setInterval(() => { void attemptCall('renew', claimed, worker).catch(() => undefined); }, RENEW_MS);
      mine.timer.unref?.();
    }
    return await withWorkExecution(claimed, run);
  } finally {
    if (--mine.users === 0) {
      clearInterval(mine.timer);
      // The call has its answer. An attempt that cannot be given back lapses by itself.
      mine.closing = (attempt?.attemptId ? attemptCall('finish', attempt, worker) : Promise.resolve())
        .then(() => undefined, () => undefined)
        .finally(() => { held.delete(key); });
      await mine.closing;
    }
  }
}

/** The host holds a fenced lease while it runs; release is not domain completion. */
export async function runWorkExecution<T>(context: WorkExecutionContext, operatorKey: string, run: (context: WorkExecutionContext) => Promise<T>, baseUrl = getBackendUrl()): Promise<T> {
  const worker = { operatorKey, agentId: context.actorId, baseUrl };
  const attempt = await claimAttempt(context, worker);
  // A renew refusal after task_set_result must not cancel a wake that already
  // delivered its closing message_send. Ziggs checks the attempt on every write;
  // a lost renew is ignored here rather than failing the whole wake.
  const timer = setInterval(() => { void attemptCall('renew', attempt, worker).catch(() => undefined); }, RENEW_MS);
  timer.unref();
  try {
    return await withWorkExecution(attempt, () => run(attempt));
  } finally {
    clearInterval(timer);
    // A stale worker never releases its replacement. Failure here keeps durable
    // inputs pending; it must not transform an execution refusal into a retry
    // without its selected authority.
    await attemptCall('finish', attempt, worker);
  }
}
