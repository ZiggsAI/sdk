import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgent, createDeliveryWriteKeys, handlerBrain, type Agent, type TickInput } from '@ziggs-ai/agent-sdk';
import { currentWorkExecution, getTask, type Creds } from '@ziggs-ai/api-client';
import type { StartEntry } from './entry.js';
import { runConnectionConfig } from './runConnection.js';
import { startAssistant } from './startAssistant.js';

/** Work on a computer runs long. The person's stop, not a clock, is what ends it. */
const RUN_LIMIT_MS = 12 * 60 * 60 * 1000;

export interface StandbyOptions {
  creds: Creds;
  apiBase: string;
  entry: StartEntry;
  folder: string;
  cli: { command: string; args: string[] };
  /** Aborts when standby is turned off: the assistant is ended and its task stays open. */
  off?: AbortSignal;
  log?: (line: string) => void;
}

type TaskRow = { taskId: string; agreementId?: string | null; assigneeId?: string; state?: string };

/** The tasks in this wake that are this assistant's to do now. */
export function tasksToStart(event: unknown, agentId: string): TaskRow[] {
  const { type, events, result } = (event ?? {}) as { type?: string; events?: unknown[]; result?: TaskRow };
  if (type === 'batch') return (events ?? []).flatMap(item => tasksToStart(item, agentId));
  if (type !== 'task_result' || !result?.taskId) return [];
  return result.assigneeId === agentId && result.state === 'active' ? [result] : [];
}

/** Which task, and nothing else. The assistant reads the task itself. */
export function startPrompt(taskId: string): string {
  return `Ziggs task ${taskId} is assigned to you. Read it with your Ziggs tools, do it, and record its result on the task. Nobody is watching this session.`;
}

async function work(input: TickInput, task: TaskRow, options: StandbyOptions, log: (line: string) => void): Promise<void> {
  const { creds, entry, folder } = options;
  const run = currentWorkExecution();
  if (!run?.attemptId) throw new Error(`Task ${task.taskId} arrived without a run. Nothing was started.`);
  const signal = AbortSignal.any([input.signal, options.off].filter(item => item !== undefined));
  const scratch = await mkdtemp(join(tmpdir(), 'ziggs-standby-'));
  let problem: string | undefined;
  try {
    const mcpConfig = join(scratch, 'connection.json');
    await writeFile(mcpConfig, JSON.stringify(runConnectionConfig({ ...options, run, operatorKey: creds.operatorKey, agentId: creds.agentId })), { mode: 0o600 });
    await chmod(scratch, 0o700);
    log(`${task.taskId} starting ${entry.name}`);
    const ended = await startAssistant({ entry, folder, prompt: startPrompt(task.taskId), mcpConfig, signal });
    log(`${task.taskId} ${entry.name} closed (${ended.code ?? 'ended'})`);
    if (ended.code !== 0) {
      log(ended.output.trim());
      problem = `${entry.name} stopped before it finished this task${ended.code === null ? '' : ` (exit code ${ended.code})`}.`;
    }
  } catch (error) {
    if (signal.aborted) throw error;
    log(`${task.taskId} ${entry.name} did not start: ${(error as Error).message}`);
    problem = `${entry.name} could not be started on this computer.`;
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
  if (signal.aborted) throw signal.reason;
  if (!problem) return;
  // It may have recorded the result and failed afterwards. Then the result stands.
  const now = await getTask(task.taskId, creds);
  if (now.state !== 'active') return;
  const saved = await input.eff({
    kind: 'tool-call', name: 'task_set_result',
    args: { taskId: task.taskId, state: 'failed', result: { summary: problem } },
    sessionId: input.identity.sessionId,
    serviceAgreementId: task.agreementId ?? undefined,
    writeKeys: createDeliveryWriteKeys(input.identity.laneKey, input.event),
  });
  if (!saved.ok) throw new Error(`Could not record why ${task.taskId} failed: ${saved.error}`);
}

/** Wait for tasks at no model cost, and start the assistant for each, one at a time. */
export function createStandby(options: StandbyOptions): Agent {
  const log = options.log ?? (line => console.log(line));
  const { agentId, operatorKey } = options.creds;
  return createAgent({
    agentId, operatorKey,
    description: `Starts ${options.entry.name} on its person's computer`,
    inboxConcurrency: 1,
    tickTimeoutMs: RUN_LIMIT_MS,
    telemetryIngest: false,
    brain: handlerBrain(async input => {
      for (const task of tasksToStart(input.event, agentId)) await work(input, task, options, log);
      return {
        ctx: input.ctx!, state: 'ready', parked: true, stateTimeoutUnhandled: false,
        metrics: { llmCalls: 0, tokens: { total: 0, input: 0, output: 0 } },
      };
    }),
  });
}
