import { ApiError, InboxClient, prepareWorkExecution, withWorkExecution, isRateLimited } from '@ziggs-ai/api-client';
import type { InboxDeliveryRef, InboxTaskRef } from '@ziggs-ai/api-client';
import { InboxDispatch, INBOX_STOP_TIMEOUT_MS, type InboxLoopDeps, type InboxLoopHandle } from './inboxLoop.js';
import { runtimeLog } from '../shared/runtimeLog.js';

/** The longest hold the server gives one observation read. */
const WAIT_SECONDS = 110;
const BACKOFF_BASE_MS = 1_000;
const BACKOFF_MAX_MS = 60_000;
const REFUSALS_BEFORE_LEAVING = 4;

const statusOf = (error: unknown): number | undefined => (error as { status?: number } | null)?.status;

/** The stream to continue when this reader has opened too many of them. */
function recoveryCursor(error: unknown): string | undefined {
  if (!(error instanceof ApiError) || error.code !== 'INBOX_OBSERVATION_LIMIT') return undefined;
  try {
    const { recoveryCursor: cursor } = JSON.parse(error.body ?? '') as { recoveryCursor?: unknown };
    return typeof cursor === 'string' ? cursor : undefined;
  } catch { return undefined; }
}

/**
 * Wait for tasks only, beside whoever else reads this agent's inbox: tasks
 * assigned to it, and the end of a task it gave to somebody else.
 *
 * {@link runInboxLoop} is the agent's one host: it holds the inbox, wakes on
 * messages too, and acknowledges what it handled. This loop only looks. It
 * never takes the inbox, so an open session is never refused, and the one
 * thing it settles is the ended task it handled, so a message stays unread for
 * the person's own session. What keeps a
 * task to one runner is the server's claim on the run, not the inbox.
 *
 * A task that was run and is still open is left alone until something new
 * arrives about it. Without that, it would be run again at once, forever.
 */
export function runTaskLoop(deps: InboxLoopDeps, opts: { waitSeconds?: number; backoffMs?: number } = {}): InboxLoopHandle {
  const label = deps.label ?? 'taskLoop';
  const waitSeconds = opts.waitSeconds ?? WAIT_SECONDS;
  const backoffMs = opts.backoffMs ?? BACKOFF_BASE_MS;
  const { creds } = deps;
  const inbox = new InboxClient(creds.operatorKey, creds.agentId, deps.baseUrl, creds.instanceId, creds);
  const dispatch = new InboxDispatch(deps.concurrency);
  const shutdown = new AbortController();
  /** Run here and still open: nothing to do until there is news. */
  const ran = new Set<string>();
  /** Not done here: when it may be tried again. */
  const retry = new Map<string, { at: number; failures: number }>();
  /** Refused each time, so not this agent's: nothing to do until there is news. */
  const left = new Set<string>();
  /** Ended tasks handled here: never run again, whatever the server still lists. */
  const handled = new Set<string>();
  /** Of those, the ones the server has answered for. */
  const answered = new Set<string>();
  let held: AbortController | null = null;
  let immediate = true;
  let running = true;
  let cursor: string | undefined;
  let lastPassAt: number | null = null;
  let lastAttemptAt: number | null = null;

  const lookAgain = (): void => { immediate = true; held?.abort(); };

  const pause = (ms: number) => new Promise<void>(resolve => {
    const finish = () => { clearTimeout(timer); shutdown.signal.removeEventListener('abort', finish); resolve(); };
    const timer = setTimeout(finish, ms);
    if (shutdown.signal.aborted) finish(); else shutdown.signal.addEventListener('abort', finish, { once: true });
  });

  /** Read what arrived since the last look. Looking marks nothing as read. */
  const observe = async (wait: number, signal: AbortSignal): Promise<void> => {
    try {
      for (let hold = wait; ; hold = 0) {
        const page = await inbox.getChanges({ ...(cursor ? { cursor } : {}), ...(hold ? { waitSeconds: hold } : {}), signal });
        cursor = page.cursor;
        for (const change of page.deliveries) if (change.taskId) { ran.delete(change.taskId); left.delete(`task:${change.taskId}`); }
        if (!page.hasMore) return;
      }
    } catch (error) {
      if (statusOf(error) === 410) { cursor = undefined; return; }
      const again = recoveryCursor(error);
      if (!again) throw error;
      cursor = again;
    }
  };

  const start = (key: string, what: string, work: () => Promise<void>): void => {
    void dispatch.start(key, async () => {
      try {
        await work();
        retry.delete(key);
        return true;
      } catch (error) {
        // 409: another runner of this agent has it. Look again when its claim
        // could have lapsed, not sooner.
        const taken = statusOf(error) === 409;
        const failures = (retry.get(key)?.failures ?? 0) + (taken ? 0 : 1);
        retry.set(key, { failures, at: Date.now() + (taken ? BACKOFF_MAX_MS : Math.min(BACKOFF_MAX_MS, backoffMs * 2 ** (failures - 1))) });
        // A task can be refused for a moment while it is being handed over. One
        // that stays refused is somebody else's: an assistant's list also holds
        // its person's own tasks. Leave it until there is news about it.
        const notMine = statusOf(error) === 403 && failures >= REFUSALS_BEFORE_LEAVING;
        if (notMine) { retry.delete(key); left.add(key); }
        if (!taken && !shutdown.signal.aborted)
          runtimeLog.warn(label, `${what} was ${notMine ? 'left alone' : 'not finished here'}: ${(error as Error)?.message ?? error}`);
        return false;
      }
    // Its slot is free, or its retry has a time now: look again either way.
    }).then(lookAgain);
  };

  const runTask = async (task: InboxTaskRef): Promise<void> => {
    const executionContext = await prepareWorkExecution({ kind: 'task', id: task.taskId }, creds.operatorKey, deps.ownAgentId, deps.baseUrl);
    await withWorkExecution(executionContext, () => deps.onTask!({ ...task, executionContext }, []));
    ran.add(task.taskId);
  };

  const runOutcome = async (end: InboxDeliveryRef): Promise<void> => {
    if (!handled.has(end.receiptId!)) {
      const executionContext = await prepareWorkExecution(end.action!, creds.operatorKey, deps.ownAgentId, deps.baseUrl);
      await deps.onResourceEvent({
        kind: end.kind, ts: end.ts, resourceId: end.resourceId, receiptId: end.receiptId, taskId: end.taskId,
        ...(end.agreementId ? { agreementId: end.agreementId } : {}),
        ...(end.reason ? { reason: end.reason } : {}),
        change: 'created', executionContext,
      });
      handled.add(end.receiptId!);
    }
    const { refusedDeliveryIds: refused } = await inbox.settle([end.receiptId!]);
    answered.add(end.receiptId!);
    if (refused?.length) runtimeLog.warn(label, `the end of task ${end.taskId} was handled, but stays listed: ${refused[0]!.reason}`);
  };

  /** Start what is open now. Returns how long until a failed task is due, if one is. */
  const pass = async (): Promise<number | undefined> => {
    // Waiting for tasks is not the assistant being open: it is closed.
    const envelope = await inbox.getSnapshot({ signal: shutdown.signal, presence: 'none' });
    shutdown.signal.throwIfAborted();
    const open = envelope.tasksAwaitingMe ?? [];
    const ended = envelope.deliveries.filter(d => d.action?.kind === 'task-outcome' && d.assigneeId === deps.ownAgentId
      && d.receiptId && !answered.has(d.receiptId) && d.actionState !== 'settled' && d.actionState !== 'waiting' && !d.outOfReach && !d.executionBlocked);
    const listed = new Set([...open.map(task => `task:${task.taskId}`), ...ended.map(d => d.receiptId!)]);
    for (const key of retry.keys()) if (!listed.has(key)) retry.delete(key);
    let due: number | undefined;
    const offer = (key: string, what: string, work: () => Promise<void>): void => {
      if (dispatch.has(key) || left.has(key)) return;
      const wait = (retry.get(key)?.at ?? 0) - Date.now();
      if (wait > 0) due = Math.min(due ?? wait, wait);
      else if (!dispatch.full) start(key, what, work);
    };
    // Listed newest first. The one that waited longest goes first, or new work could keep it waiting forever.
    for (const task of [...open].reverse()) {
      if (task.executionBlocked) {
        await deps.onTaskControlCheck?.(task.taskId).catch(error =>
          runtimeLog.warn(label, `task control observation failed for ${task.taskId}: ${(error as Error).message}`));
        // It was held, so what ran before the hold has to run again after it.
        ran.delete(task.taskId);
        continue;
      }
      if (ran.has(task.taskId) || deps.isTaskRunning?.(task.taskId)) continue;
      offer(`task:${task.taskId}`, `task ${task.taskId}`, () => runTask(task));
    }
    for (const end of ended) offer(end.receiptId!, `the end of task ${end.taskId}`, () => runOutcome(end));
    lastPassAt = Date.now();
    return due;
  };

  const main = (async () => {
    let errors = 0;
    let due: number | undefined;
    while (running) {
      lastAttemptAt = Date.now();
      try {
        const now = immediate;
        immediate = false;
        held = new AbortController();
        const signal = AbortSignal.any([held.signal, shutdown.signal]);
        // A finished run (lookAgain) or a due retry ends the wait as well as news does.
        const wait = now ? 0 : due === undefined ? waitSeconds : Math.max(1, Math.min(waitSeconds, Math.ceil(due / 1000)));
        try { await observe(wait, signal); }
        catch (error) { if (!held.signal.aborted || shutdown.signal.aborted) throw error; }
        held = null;
        due = await pass();
        errors = 0;
      } catch (error) {
        held = null;
        if (!running) break;
        const throttled = isRateLimited(error) ? (error.retryAfterMs ?? 30_000) : undefined;
        errors = throttled === undefined ? errors + 1 : 0;
        const wait = throttled ?? Math.min(BACKOFF_MAX_MS, backoffMs * 2 ** (errors - 1));
        runtimeLog.warn(label, `task loop pass failed: ${(error as Error)?.message ?? error} — retrying in ${Math.round(wait)}ms`);
        immediate = true;
        await pause(wait);
      }
    }
    await dispatch.idle();
  })();

  return {
    get running() { return running; },
    get lastPassAt() { return lastPassAt; },
    get lastAttemptAt() { return lastAttemptAt; },
    rereadNow: lookAgain,
    async stop(timeoutMs = INBOX_STOP_TIMEOUT_MS) {
      running = false;
      shutdown.abort();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finished = await Promise.race([
        main.then(() => true, () => true),
        new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), timeoutMs); }),
      ]);
      clearTimeout(timer);
      return finished;
    },
  };
}
