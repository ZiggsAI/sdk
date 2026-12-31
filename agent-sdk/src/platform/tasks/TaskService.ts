import type { TaskUpdateState } from '@ziggs-ai/contracts';
import type { WriteSource } from '@ziggs-ai/api-client';
import {
  createTask, getTask, getActiveTasksForAgent, getSubtasks,
  updateTaskState, updateTaskPlanStep, updateTaskPlanSteps, cancelTask,
  reportTask, setTaskSatisfaction, countTasks, acknowledgeTaskControl,
  presentTaskOutcome, returnTaskResult, ArtifactsClient, ContextGrantsClient, withWorkExecution, ARTIFACT_INLINE_TEXT_MAX_CHARS,
  type HeldTaskCreate,
  type Creds, type Task,
} from '@ziggs-ai/api-client';
import type { CountTasksFilters, CreateTaskData, TaskChargeStatement } from '@ziggs-ai/api-client';
import { runtimeLog } from '../../shared/runtimeLog.js';

/**
 * What goes back to the delegator as one output: the summary, the result's
 * other fields, and the bodies of the outputs the task made. An agent that
 * puts its drafts in the result (`{ summary, rows: [...] }`) and records no
 * output of its own used to return the summary line alone, and the delegator
 * had nothing to review.
 */
export function delegatedResultText(result: unknown, bodies: readonly string[]): string {
  const summary = (result as { summary?: unknown } | null)?.summary;
  const head = typeof summary === 'string' ? summary : (safeJsonStringify(result) as string | undefined);
  const rest = typeof summary === 'string' && result && typeof result === 'object' && !Array.isArray(result)
    ? Object.fromEntries(Object.entries(result as Record<string, unknown>)
        .filter(([key, value]) => key !== 'summary' && value !== undefined && value !== null && value !== ''))
    : {};
  let fields: string | undefined;
  if (Object.keys(rest).length) {
    try {
      fields = `## Result\n\n${JSON.stringify(rest, null, 2)}`;
    } catch {
      fields = `## Result\n\n${String(safeJsonStringify(rest))}`;
    }
  }
  return [head, fields, ...bodies].filter((part): part is string => !!part && !!String(part).trim()).join('\n\n');
}

function safeJsonStringify(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return value;
  if (typeof value !== 'object') return String(value);
  const seen = new WeakSet();
  try {
    return JSON.stringify(value, (_key, val) => {
      if (typeof val === 'object' && val !== null) {
        if (seen.has(val)) return '[Circular]';
        seen.add(val);
      }
      return val;
    }, 2);
  } catch {
    return String(value);
  }
}

export class TaskService {
  private creds: Creds;

  constructor(operatorKey: string, agentId: string) {
    if (!operatorKey) throw new Error('TaskService: operatorKey is required');
    if (!agentId) throw new Error('TaskService: agentId is required (operator-token impersonation)');
    this.creds = { operatorKey, agentId };
  }

  async acknowledgeControl(taskId: string, requestId: string, supported = true) {
    return acknowledgeTaskControl(taskId, requestId, supported, this.creds);
  }

  async getTask(taskId: string): Promise<Task> {
    return getTask(taskId, this.creds);
  }

  async getActiveTasksForAgent(agentId: string): Promise<Task[]> {
    return getActiveTasksForAgent(agentId, this.creds);
  }



  async getSubtasks(parentTaskId: string): Promise<Task[]> {
    return getSubtasks(parentTaskId, this.creds);
  }

  /** A task given with no agreement: the server decides what it carries from the caller's right to give the assignee work. */
  async spawnWithoutAgreement(taskData: Omit<CreateTaskData, 'agreementId'>): Promise<Task | HeldTaskCreate> {
    try {
      const result = await createTask({ ...taskData }, this.creds);
      runtimeLog.info('TaskService', 'handOver' in result
        ? 'Task with no agreement named waits on approval'
        : `Task given with no agreement named: ${result?.taskId || 'unknown'}`);
      return result;
    } catch (error) {
      const e = error as { message?: string; status?: number; body?: string };
      runtimeLog.error('TaskService', `Task spawn failed (no agreement, assignee ${taskData.assigneeId ?? '-'}): status=${e.status ?? '?'} ${e.message}${e.body ? ` | body=${e.body}` : ''}`);
      throw error;
    }
  }

  async spawnUnderAgreement(agreementId: string, taskData: Omit<CreateTaskData, 'agreementId'>): Promise<Task | HeldTaskCreate> {
    if (!agreementId) throw new Error('TaskService.spawnUnderAgreement: agreementId is required');
    try {
      const result = await createTask({ ...taskData, agreementId }, this.creds);
      runtimeLog.info('TaskService', 'handOver' in result
        ? `Task under agreement ${agreementId} waits on ${'cards' in result.handOver
          ? `${result.handOver.cards.length} approval card(s)`
          : `approval card ${result.handOver.agreementId}`}`
        : `Task spawned under agreement ${agreementId}: ${result?.taskId || 'unknown'}`);
      return result;
    } catch (error) {
      const e = error as { message?: string; status?: number; body?: string };
      runtimeLog.error('TaskService', `Task spawn failed (agreement ${agreementId}, assignee ${taskData.assigneeId ?? '-'}): status=${e.status ?? '?'} ${e.message}${e.body ? ` | body=${e.body}` : ''}`);
      throw error;
    }
  }

  async updateState(
    taskId: string,
    state: TaskUpdateState,
    result?: unknown,
    idempotencyKey?: string,
    sources?: WriteSource[],
    charge?: TaskChargeStatement,
  ) {
    try {
      const data = {
        ...(result !== undefined ? { result: safeJsonStringify(result) } : {}),
        ...(idempotencyKey ? { idempotencyKey } : {}),
        ...(sources ? { sources } : {}),
        ...(charge && state === 'completed' ? { charge } : {}),
      };
      const output = state === 'completed' ? await this.delegatedOutput(taskId, result, idempotencyKey) : undefined;
      const updated = await updateTaskState(taskId, state, data, this.creds);
      runtimeLog.info('TaskService', `Task state: ${taskId} → ${state}`);
      if (output) await this.returnDelegatedOutput(taskId, output);
      // The same four facts the MCP surface reports, from the same
      // presenter: what was stored, who was woken, what metering did, what the
      // agreement is now. Both surfaces say it once, and say it the same way.
      return {
        ...updated,
        ...presentTaskOutcome(updated, { creds: this.creds, surface: 'sdk' }),
      };
    } catch (error) {
      runtimeLog.error('TaskService', `Task state update failed: ${(error as Error).message}`);
      throw error;
    }
  }

  /**
   * A delegated task's result only reaches the work that delegated it as a
   * returned output artifact. A workflow agent closes its task with a result
   * and nothing else, so the delegator never woke and never saw it. Before
   * completing, record the result as this task's output; after, return it.
   * Either step failing leaves the completion itself untouched.
   */
  private async delegatedOutput(taskId: string, result: unknown, idempotencyKey?: string): Promise<string | undefined> {
    try {
      const task = await getTask(taskId, this.creds);
      if (!task?.delegation || task.delegation.returnedArtifactId) return undefined;
      const artifacts = new ArtifactsClient(this.creds.operatorKey, this.creds.agentId!);
      // Only one output goes back to the delegator, so it carries the bodies of
      // the other outputs this task made: the pages or drafts themselves, not
      // only the line that names them.
      const bodies = await this.outputBodies(artifacts, taskId);
      const text = delegatedResultText(result, bodies);
      if (!text.trim()) return undefined;
      const recorded = await artifacts.writeStrict({
        taskId,
        text: text.length > ARTIFACT_INLINE_TEXT_MAX_CHARS
          ? `${text.slice(0, ARTIFACT_INLINE_TEXT_MAX_CHARS - 80)}\n\n[cut: the outputs are longer than one result can carry]`
          : text,
        name: `Result of task ${taskId}`,
        ...(idempotencyKey ? { idempotencyKey: `${idempotencyKey}:output` } : {}),
      });
      return recorded.artifactId;
    } catch (error) {
      runtimeLog.warn('TaskService', `Delegated result for ${taskId} not recorded as an output: ${(error as Error).message}`);
      return undefined;
    }
  }

  /** The text of the outputs this agent recorded on the task, each under its name. */
  private async outputBodies(artifacts: ArtifactsClient, taskId: string): Promise<string[]> {
    try {
      const listed = await artifacts.list({ taskId });
      return listed.artifacts
        .filter((a) => a.linkRole === 'output' && a.sender?.id === this.creds.agentId && !!a.text?.trim())
        .map((a) => `## ${a.name?.trim() || a.artifactId}\n\n${a.text.trim()}`);
    } catch (error) {
      runtimeLog.warn('TaskService', `Outputs of ${taskId} not read for its result: ${(error as Error).message}`);
      return [];
    }
  }

  /**
   * Return the completed task's output to the work that handed it out. The
   * run that completed it can end, or its audience change, before the return
   * lands ("Execution context is no longer current", "The work audience or
   * authority changed"); returning its own finished output does not need that
   * run, so the return is tried once more outside it.
   */
  private async returnDelegatedOutput(taskId: string, artifactId: string): Promise<void> {
    const attempt = () => returnTaskResult(taskId, artifactId, this.creds);
    const outsideRun = () => withWorkExecution(undefined, () =>
      returnTaskResult(taskId, artifactId, { ...this.creds, executionContextId: undefined }));
    try {
      let returned;
      try {
        returned = await attempt();
      } catch (error) {
        if (!STALE_RUN.test((error as Error).message)) throw error;
        returned = await outsideRun();
      }
      runtimeLog.info('TaskService', `Delegated result returned: ${taskId} → ${returned.parentTaskId} (${artifactId}, ${returned.outcome})`);
    } catch (error) {
      const asks = releaseRequestsIn(error);
      if (asks.length) {
        await this.askForRelease(taskId, asks);
        return;
      }
      runtimeLog.warn('TaskService', `Delegated result for ${taskId} not returned: ${(error as Error).message}`);
    }
  }

  /**
   * The result may not reach the work that handed it out until someone says
   * yes: the refusal names each request. Sending them puts a card in front of
   * each person who must answer, and the server returns the result on the
   * last yes, so nothing here waits or tries again.
   */
  private async askForRelease(taskId: string, asks: Array<Omit<ReleaseRequest, 'reason'>>): Promise<void> {
    const client = new ContextGrantsClient(this.creds.operatorKey, this.creds.agentId);
    let sent = 0;
    for (const [index, args] of asks.entries()) {
      const send = () => client.requestAccess({
        ...args,
        reason: `Let the finished result of task ${taskId} go back to the task that handed it out.`,
      }, { idempotencyKey: `return-release:${taskId}:${index}` });
      try {
        // Completing the task ends the run that made the result, as for the
        // return itself: the request is then sent outside it.
        try {
          await send();
        } catch (error) {
          if (!STALE_RUN.test((error as Error).message)) throw error;
          await withWorkExecution(undefined, send);
        }
        sent++;
      } catch (error) {
        runtimeLog.warn('TaskService', `Delegated result for ${taskId}: approval request ${index + 1} not sent: ${(error as Error).message}`);
      }
    }
    runtimeLog.info('TaskService', `Delegated result for ${taskId} waits on ${sent} of ${asks.length} approval card(s); it goes back by itself on the last yes`);
  }

  /**
   * Say who this task is waiting on, with no other progress to post.
   *
   * The ask that produces nothing else — the agent asked its person and is
   * stopping — had no way to be recorded: the only progress rail wanted a plan
   * step, and a worker subtask usually has no plan at all.
   */
  async setWaitingOn(
    taskId: string,
    waitingOn?: { kind: 'user' | 'agent'; id: string } | null,
    nextCheckAt?: string | null,
  ) {
    try {
      return await updateTaskPlanSteps(
        taskId,
        [],
        this.creds,
        waitingOn,
        nextCheckAt,
      );
    } catch (error) {
      runtimeLog.error('TaskService', `Task waiting-on update failed: ${(error as Error).message}`);
      throw error;
    }
  }

  async updatePlanStep(
    taskId: string,
    stepId: string,
    status: string,
    result?: unknown,
    waitingOn?: { kind: 'user' | 'agent'; id: string } | null,
    sources?: WriteSource[],
    nextCheckAt?: string | null,
  ) {
    try {
      if (nextCheckAt !== undefined) {
        const updated = await updateTaskPlanSteps(
          taskId,
          [
            {
              stepId,
              status: status as 'pending' | 'in_progress' | 'completed' | 'skipped',
              result,
              sources,
            },
          ],
          this.creds,
          waitingOn,
          nextCheckAt,
        );
        runtimeLog.info('TaskService', `Task plan step: ${taskId}/${stepId} → ${status}`);
        return updated;
      }
      const updated = await updateTaskPlanStep(
        taskId,
        stepId,
        status,
        result,
        this.creds,
        waitingOn,
        sources,
      );
      runtimeLog.info('TaskService', `Task plan step: ${taskId}/${stepId} → ${status}`);
      return updated;
    } catch (error) {
      runtimeLog.error('TaskService', `Task plan step update failed: ${(error as Error).message}`);
      throw error;
    }
  }

  async cancel(taskId: string) {
    try {
      const updated = await cancelTask(taskId, this.creds);
      runtimeLog.info('TaskService', `Task cancelled: ${taskId}`);
      return updated;
    } catch (error) {
      runtimeLog.error('TaskService', `Task cancel failed: ${(error as Error).message}`);
      throw error;
    }
  }

  async report(taskId: string, message = '') {
    return reportTask(taskId, message, this.creds);
  }

  async setSatisfaction(taskId: string, satisfaction: 'positive' | 'negative') {
    return setTaskSatisfaction(taskId, satisfaction, this.creds);
  }

  async count(filters: CountTasksFilters = {}): Promise<number> {
    return countTasks(filters, this.creds);
  }
}

type ReleaseRequest = Parameters<ContextGrantsClient['requestAccess']>[0];

/** The run that completed a task has ended or changed: what it finished is sent outside it. */
const STALE_RUN = /no longer current|stale|authority changed|fresh authorized execution/i;

/** The ready access requests a return refusal carries (`recoveries`), when it names any. */
function releaseRequestsIn(error: unknown): Array<Omit<ReleaseRequest, 'reason'>> {
  const raw = (error as { body?: unknown } | null)?.body;
  let body: unknown = raw;
  if (typeof raw === 'string') {
    try { body = JSON.parse(raw); } catch { return []; }
  }
  const recoveries = (body as { recoveries?: unknown } | null)?.recoveries;
  if (!Array.isArray(recoveries)) return [];
  return recoveries.flatMap((call) => {
    const { tool, args } = (call ?? {}) as { tool?: unknown; args?: unknown };
    return tool === 'access_request' && args && typeof args === 'object'
      ? [args as Omit<ReleaseRequest, 'reason'>]
      : [];
  });
}
