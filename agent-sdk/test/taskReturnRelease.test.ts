import { test } from 'node:test';
import assert from 'node:assert/strict';

/**
 * A finished delegated result whose way back needs someone's yes: the refusal
 * lists the requests, and the runtime sends each one so the people who must
 * answer get their cards. The server returns the result on the last yes.
 */
test('a delegated result refused for want of consent asks for it', async (t) => {
  const release = {
    scopeKind: 'artifact',
    scopeId: 'output',
    permission: 'read',
    holders: [{ kind: 'user', id: 'customer' }],
    contributionTo: { kind: 'agreement', id: 'customer-hire' },
    releaseSource: { kind: 'task', id: 'child' },
    recipientId: 'offerer',
  };
  const refusal = Object.assign(new Error('Derived output needs source-release consent before sharing'), {
    status: 403,
    body: JSON.stringify({
      code: 'OUTPUT_RELEASE_REQUIRED',
      recoveries: [
        { tool: 'access_request', args: { ...release, releaseSource: undefined, recipientId: undefined } },
        { tool: 'access_request', args: release },
        { tool: 'something_else', args: {} },
      ],
    }),
  });
  const returnTaskResult = t.mock.fn(async () => { throw refusal; });
  const requestAccess = t.mock.fn(async () => ({ status: 'pending_approval', agreementId: 'card' }));
  const warnings: string[] = [];

  t.mock.module('@ziggs-ai/api-client', {
    namedExports: {
      getTask: async () => ({ taskId: 'child', state: 'active', delegation: { instructionArtifactId: 'brief' } }),
      updateTaskState: async () => ({ taskId: 'child', state: 'completed' }),
      presentTaskOutcome: () => ({}),
      returnTaskResult,
      withWorkExecution: async (_ctx: unknown, run: () => unknown) => run(),
      ArtifactsClient: class { async writeStrict() { return { artifactId: 'output' }; } async list() { return { artifacts: [] }; } },
      ContextGrantsClient: class { requestAccess = requestAccess; },
      ARTIFACT_INLINE_TEXT_MAX_CHARS: 50_000,
      createTask: async () => ({}), getActiveTasksForAgent: async () => [], getSubtasks: async () => [],
      updateTaskPlanStep: async () => ({}), updateTaskPlanSteps: async () => ({}), cancelTask: async () => ({}),
      reportTask: async () => ({}), setTaskSatisfaction: async () => ({}), countTasks: async () => 0,
      acknowledgeTaskControl: async () => ({}),
      runtimeLog: { debug() {}, info() {}, warn(_: string, m: string) { warnings.push(m); }, error() {} },
      resetRuntimeLogLevelCache() {},
    },
  });
  const { TaskService } = await import('../src/platform/tasks/TaskService.js');
  const service = new TaskService('opk.test', 'writer');

  await service.updateState('child', 'completed', { summary: 'Caption written' });

  assert.equal(returnTaskResult.mock.calls.length, 1, 'the return is tried once, not again outside the run');
  assert.equal(requestAccess.mock.calls.length, 2, 'one request per access_request in the refusal');
  const [first, second] = requestAccess.mock.calls.map((call) => (call.arguments as unknown[]) as [Record<string, unknown>, { idempotencyKey?: string }]);
  assert.equal(first[0].scopeId, 'output');
  assert.match(String(first[0].reason), /task child/);
  assert.deepEqual(second[0].releaseSource, { kind: 'task', id: 'child' });
  assert.equal(second[0].recipientId, 'offerer');
  assert.equal(second[1].idempotencyKey, 'return-release:child:1');
  assert.deepEqual(warnings, [], 'asking is the expected path, not a warning');
});
