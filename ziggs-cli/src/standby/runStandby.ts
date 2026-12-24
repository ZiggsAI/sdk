import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgent, createDeliveryWriteKeys, handlerBrain, type Agent, type TickInput } from '@ziggs-ai/agent-sdk';
import { currentWorkExecution, getSubtasks, getTask, withWorkExecution, type Creds } from '@ziggs-ai/api-client';
import type { StartEntry } from './entry.js';
import { noteStart } from './leftover.js';
import { writeRunConnection } from './runConnection.js';
import { startAssistant } from './startAssistant.js';
import { reportClosedStart } from './closedStart.js';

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
/** Why the assistant starts: its task, or the end of a task it gave. */
type Cause = { kind: 'task' | 'ended'; task: TaskRow };

/** The tasks in this wake that are this assistant's to do now. */
export function tasksToStart(event: unknown, agentId: string): TaskRow[] {
  const { type, events, result } = (event ?? {}) as { type?: string; events?: unknown[]; result?: TaskRow };
  if (type === 'batch') return (events ?? []).flatMap(item => tasksToStart(item, agentId));
  if (type !== 'task_result' || !result?.taskId) return [];
  return result.assigneeId === agentId && result.state === 'active' ? [result] : [];
}

/** The task in this wake that this assistant gave and that has ended. */
export function endedTask(event: unknown): string | undefined {
  const { type, resource } = (event ?? {}) as { type?: string; resource?: { taskId?: string; executionContext?: { action?: { kind?: string } } } };
  return type === 'resource_changed' && resource?.executionContext?.action?.kind === 'task-outcome' ? resource.taskId : undefined;
}

/** Which task, and nothing else. The assistant reads the task itself. */
export function startPrompt(taskId: string, kind: Cause['kind'] = 'task'): string {
  return kind === 'task'
    ? `Ziggs task ${taskId} is assigned to you. Read it with your Ziggs tools, do it, and record its result on the task. If you cannot do it, record it as failed and say why. If the work goes on later, such as a check before a deadline, post your progress with nextCheckAt set to when you look again, and stop: you are started again then. Nobody is watching this session.`
    : `Ziggs task ${taskId}, which you gave, has ended. Read it and its result with your Ziggs tools, and carry on with what you gave it for. If it was part of a task assigned to you, record that task's result. Nobody is watching this session.`;
}

/** The assistant arranged to look at this task again later. */
export function waitsForCheck(task: { nextCheckAt?: string | null }, now = Date.now()): boolean {
  return !!task.nextCheckAt && new Date(task.nextCheckAt).getTime() > now;
}

/** Read outside the run: once the task is closed, the run that closed it may not read it. */
const look = <T>(read: () => Promise<T>): Promise<T> => withWorkExecution(undefined, read);

/** Say on an open task of this assistant why nobody is doing it any more. True when it had to. */
async function recordFailure(input: TickInput, taskId: string, problem: string, creds: Creds): Promise<boolean> {
  // It may have recorded the result and failed afterwards. Then the result stands.
  const now = await look(() => getTask(taskId, creds));
  if (now.state !== 'active' || now.assigneeId !== creds.agentId) return false;
  // It arranged to look again later: ending this run is what it meant to do.
  // The server starts it again at that time.
  if (waitsForCheck(now)) return false;
  // It gave part of the work away and waits: the end of that part starts it again.
  if ((await look(() => getSubtasks(taskId, creds))).some(part => part.state === 'active')) return false;
  const saved = await input.eff({
    kind: 'tool-call', name: 'task_set_result',
    args: { taskId, state: 'failed', result: { summary: problem } },
    sessionId: input.identity.sessionId,
    serviceAgreementId: now.agreementId ?? undefined,
    writeKeys: createDeliveryWriteKeys(input.identity.laneKey, input.event),
  });
  if (!saved.ok) throw new Error(`Could not record why ${taskId} failed: ${saved.error}`);
  return true;
}

async function work(input: TickInput, { kind, task }: Cause, options: StandbyOptions, log: (line: string) => void): Promise<void> {
  const { creds, entry, folder } = options;
  const run = currentWorkExecution();
  if (!run?.attemptId) throw new Error(`Task ${task.taskId} arrived without a run. Nothing was started.`);
  const signal = AbortSignal.any([input.signal, options.off].filter(item => item !== undefined));
  const scratch = await mkdtemp(join(tmpdir(), 'ziggs-standby-'));
  let problem: string;
  let output = '';
  let noted: Promise<() => Promise<void>> | undefined;
  try {
    const connection = await writeRunConnection(scratch, { ...options, run, operatorKey: process.env.ZIGGS_OPERATOR_KEY?.trim(), agentId: creds.agentId });
    log(`${task.taskId} starting ${entry.name}`);
    const ended = await startAssistant({ entry, folder, prompt: startPrompt(task.taskId, kind), ...connection, signal, onStart: group => {
      noted = noteStart(group);
      void reportClosedStart(creds, options.apiBase, true);
    } });
    log(`${task.taskId} ${entry.name} closed (${ended.code ?? 'ended'})`);
    output = ended.output.trim();
    if (ended.code !== 0) {
      problem = `${entry.name} stopped before it finished this task${ended.code === null ? '' : ` (exit code ${ended.code})`}.`;
    } else problem = `${entry.name} closed without recording a result.`;
  } catch (error) {
    if (signal.aborted) throw error;
    log(`${task.taskId} ${entry.name} did not start: ${(error as Error).message}`);
    // Nobody else is waiting on this one, and nothing was done: try it again.
    if (kind === 'ended') throw error;
    problem = `${entry.name} could not be started on this computer.`;
  } finally {
    await noted?.then(crossOff => crossOff()).catch(() => { /* only a note */ });
    await rm(scratch, { recursive: true, force: true });
  }
  if (signal.aborted) throw signal.reason;
  const own = kind === 'task' ? task.taskId : (await look(() => getTask(task.taskId, creds))).parentTaskId;
  if (!own) return;
  // What it printed stays on this computer: it can hold anything.
  if (await recordedOrLogged(() => recordFailure(input, own, problem, creds), own, entry.name, log) && output) log(output);
}

/**
 * Record why nobody is doing the task, or say on this computer that it could
 * not be recorded. Never throws: the assistant has already run, and a throw
 * would start it again on the same task, as often as the server refuses.
 */
export async function recordedOrLogged(record: () => Promise<boolean>, taskId: string, name: string, log: (line: string) => void): Promise<boolean> {
  try { return await record(); }
  catch (error) {
    log(`${taskId} ${name} is not started again: ${(error as Error).message}`);
    return false;
  }
}

/** Wait for tasks at no model cost, and start the assistant for each, one at a time. */
export function createStandby(options: StandbyOptions): Agent {
  const log = options.log ?? (line => console.log(line));
  const { agentId, operatorKey } = options.creds;
  return createAgent({
    agentId, operatorKey,
    description: `Starts ${options.entry.name} on its person's computer`,
    wakesOn: 'tasks',
    inboxConcurrency: 1,
    tickTimeoutMs: RUN_LIMIT_MS,
    telemetryIngest: false,
    brain: handlerBrain(async input => {
      const ended = endedTask(input.event);
      if (ended) await work(input, { kind: 'ended', task: { taskId: ended } }, options, log);
      for (const task of tasksToStart(input.event, agentId)) await work(input, { kind: 'task', task }, options, log);
      return {
        ctx: input.ctx!, state: 'ready', parked: true, stateTimeoutUnhandled: false,
        metrics: { llmCalls: 0, tokens: { total: 0, input: 0, output: 0 } },
      };
    }),
  });
}
