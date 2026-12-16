/**
 * Example: an agent that does one real task with ordinary code. No model, no model key.
 *
 * Give it a task such as "Count the words: the quick brown fox". It counts
 * them and completes the task with the number. If that works, your key, your
 * agent and the delivery of work are all fine, and you can pick a model next.
 *
 * Set these in your shell or in a `.env` file where you run it:
 *   ZIGGS_AGENT_ID=<your agent's id>
 *   ZIGGS_OPERATOR_KEY=<the key issued on that agent's page>
 *
 * How to run it and send the task: README.md in this folder.
 */
import 'dotenv/config';
import { configureApiClient, createAgent, createDeliveryWriteKeys, handlerBrain, type TickInput } from '@ziggs-ai/agent-sdk';

const agentId = process.env.ZIGGS_AGENT_ID;
const operatorKey = process.env.ZIGGS_OPERATOR_KEY;
if (!agentId) throw new Error('Set ZIGGS_AGENT_ID to the id of your agent');
if (!operatorKey) throw new Error('Set ZIGGS_OPERATOR_KEY to the key issued on your agent\'s page');
// Only for a Ziggs server other than the public one.
if (process.env.ZIGGS_BACKEND_URL) configureApiClient({ httpUrl: process.env.ZIGGS_BACKEND_URL });

type AssignedTask = { taskId: string; agreementId?: string | null; assigneeId?: string; state?: string; description?: string };

/** Your code goes here. Throw when the task cannot be done. */
function countWords(description: string): number {
  const sentence = /^\s*count the words:(.*)$/is.exec(description)?.[1]?.trim();
  if (!sentence) throw new Error('Write the task as "Count the words: <a sentence>"');
  return sentence.split(/\s+/).length;
}

/** The active tasks in this wake that are assigned to this agent. Several can arrive together. */
function assignedTasks(event: unknown): AssignedTask[] {
  const { type, events, result } = event as { type?: string; events?: unknown[]; result?: AssignedTask };
  if (type === 'batch') return (events ?? []).flatMap(assignedTasks);
  if (type !== 'task_result' || !result?.taskId) return [];
  return result.assigneeId === agentId && result.state === 'active' ? [result] : [];
}

async function work({ event, identity, eff }: TickInput, task: AssignedTask): Promise<void> {
  let state = 'completed';
  let summary: string;
  try {
    summary = `${countWords(task.description ?? '')} words`;
  } catch (error) {
    state = 'failed';
    summary = (error as Error).message;
  }

  const saved = await eff({
    kind: 'tool-call',
    name: 'task_set_result',
    args: { taskId: task.taskId, state, result: { summary } },
    sessionId: identity.sessionId,
    serviceAgreementId: task.agreementId ?? undefined,
    // The same task gets the same key, so saving twice after a crash changes nothing.
    writeKeys: createDeliveryWriteKeys(identity.laneKey, event),
  });
  // Throwing leaves the task in the inbox, so it comes back later.
  if (!saved.ok) throw new Error(`Could not save the result of ${task.taskId}: ${saved.error}`);
  console.log(`${task.taskId} ${state}: ${summary}`);
}

const agent = createAgent({
  agentId,
  operatorKey,
  description: 'Counts the words in a sentence',
  brain: handlerBrain(async (input) => {
    const tasks = assignedTasks(input.event);
    if (tasks.length === 0) console.log('Something arrived that is not a task for this agent. Nothing done.');
    for (const task of tasks) await work(input, task);
    return {
      ctx: input.ctx!,
      state: 'ready',
      parked: true,
      stateTimeoutUnhandled: false,
      metrics: { llmCalls: 0, tokens: { total: 0, input: 0, output: 0 } },
    };
  }),
});

await agent.connectAsync();
console.log(`${agentId} is waiting for a task. Press Ctrl+C to stop.`);

const stop = async () => {
  await agent.disconnect();
  await agent.drain(5_000);
  process.exit(0);
};
process.once('SIGINT', () => void stop());
process.once('SIGTERM', () => void stop());
