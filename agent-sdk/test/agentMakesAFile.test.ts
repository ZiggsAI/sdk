/**
 * Every agent can make a file. A Claude-brain agent and an agent wrapped
 * around an MCP server both carry `artifact_record`, and the MCP agent's
 * states bind it to an action, because only tools bound to an action reach
 * the model. A step-by-step agent woken in a brain is told which one, so it
 * knows where a file it records goes.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createAgent } from '../src/Agent.js';
import { createMcpAgent, mcpAgentWorkflow } from '../src/mcp/createMcpAgent.js';
import { PromptBuilder } from '../src/runtime/PromptBuilder.js';
import { TASK_INTAKE_STATE } from '../src/runtime/taskIntake.js';
import type { Ctx, Workflow } from '../src/types.js';

const TOOLS = [{ name: 'search_issues', description: 'Search issues' }];

function boundTools(wf: Workflow, state: string): string[] {
  const s = wf.states[state];
  assert.ok(s && s.kind === 'thinking', `${state} is a thinking state`);
  if (s.kind !== 'thinking') return [];
  return Object.values(s.actions).map((a) => a.tool).filter((t): t is string => !!t);
}

describe('both agent kinds can make a file', () => {
  it('a Claude-brain agent has artifact_record without opting in', async () => {
    const agent = createAgent({
      cognition: 'claude-sdk',
      anthropicKey: 'sk-ant-test',
      operatorKey: 'op-key',
      agentId: 'claude-agent',
      description: 'A hosted agent',
    });
    const names = (await agent.toolManager.getAvailableTools()).map((t) => t.schema.function.name);
    assert.ok(names.includes('artifact_record'));
  });

  it('an MCP agent has artifact_record registered', async () => {
    const { agent, closeMcp } = await createMcpAgent({
      transport: { type: 'ziggs-per-user', baseUrl: 'https://api.example.test', agentId: 'mcp-agent', operatorKey: 'op_k' },
      agentId: 'mcp-agent',
      operatorKey: 'op_k',
      name: 'Issues',
      description: 'works with issues',
      anthropicKey: 'sk-ant-test',
      toolSchema: [{ name: 'search_issues', description: 'Search issues', inputSchema: { type: 'object' } }],
    });
    try {
      assert.ok(agent.toolManager.getTool('artifact_record'));
    } finally {
      await closeMcp();
    }
  });

  it('an MCP agent offers artifact_record to the model in idle and in the task intake', () => {
    const wf = mcpAgentWorkflow(undefined, 'Issues agent', TOOLS);
    for (const state of ['idle', TASK_INTAKE_STATE]) {
      const tools = boundTools(wf, state);
      assert.ok(tools.includes('artifact_record'), `${state} binds artifact_record`);
      assert.ok(tools.includes('search_issues'), `${state} binds the MCP tools`);
      assert.equal(new Set(tools).size, tools.length, `${state} binds no tool twice`);
    }
  });
});

describe('a step-by-step agent knows the brain it works in', () => {
  const ctx = {
    identity: { agentId: 'agent-1', sessionId: 'lane-1', laneKey: 'agent-1:lane-1' },
    tasks: {}, activeAgreementId: null, activeTaskId: null, pendingProposalAgreementId: null,
    pendingSubtasks: {}, collectedResults: [], delegatedAgreementIds: [], toolResults: [],
    lastOutcome: { kind: 'enter' },
  } as Ctx;
  const build = (context: Record<string, unknown>) => new PromptBuilder().buildFromState({
    statePrompt: { role: 'r', goal: 'g' },
    actions: {},
    serverContext: { context: { history: [], agreements: [], agents: [], users: [], ...context }, tools: [] },
    incomingEvent: null,
    definition: { description: 'd' },
    sessionId: 'lane-1',
    stateId: 'idle',
    ctx,
  });

  it('names the brain and says how to put an artifact in it', () => {
    const prompt = build({ bucket: { bucket: { bucketId: 'bkt_launch', name: 'Launch plan', audience: ['user-1'] }, threads: [], artifacts: [] } });
    assert.match(prompt, /You are working in the brain "Launch plan" \(bkt_launch\)\. To put a text artifact in it for everyone here, pass bucketId "bkt_launch" to artifact_record\./);
    assert.match(prompt, /Without bucketId the artifact is only for whoever you are working for/);
  });

  it('says nothing about a brain when the wake is not in one', () => {
    assert.doesNotMatch(build({}), /<brain>/);
  });
});
