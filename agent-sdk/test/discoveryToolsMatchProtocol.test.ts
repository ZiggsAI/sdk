/**
 * The hosted protocol tells an agent to search before it declines work. The
 * tools it names and the tools the agent holds must be the same ones.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createAgent } from '../src/Agent.js';
import { claudeSdkProtocolFor } from '../src/brain/claudeSdkProtocol.js';
import { isHostedDeferred } from '../src/brain/hostedToolSurface.js';
import { DISCOVERY_TOOLS } from '../src/platform/tools/tier2/discoveryTools.js';
import { LISTING_TOOLS } from '../src/platform/tools/tier2/listingTools.js';
import { STORE_SEARCH_BEFORE_DECLINE_POLICY, storeSearchBeforeDeclinePolicyFor } from '../src/storeSearchBeforeDeclinePolicy.js';
import { toolName } from '../src/tools/defineTool.js';

const HOSTED = {
  cognition: 'claude-sdk' as const,
  anthropicKey: 'sk-ant-test',
  operatorKey: 'op-key',
  agentId: 'hosted-agent',
  description: 'A hosted agent',
};
const RULE_TOOLS = ['agent_search', 'marketplace_view', 'request_post'];

async function surface(options: Record<string, unknown>) {
  const agent = createAgent({ ...HOSTED, ...options });
  const held = (await agent.toolManager.getAvailableTools()).map((t) => toolName(t) ?? '');
  const protocol = claudeSdkProtocolFor(held);
  const rule = protocol.split('\n').find((line) => line.startsWith('- When asked for work you cannot do yourself'));
  assert.ok(rule, 'the protocol has no rule for work the agent cannot do');
  return { held, rule };
}

/** Told to call it, so it must hold it. "you cannot post" names no tool. */
function assertNamesOnlyHeldTools({ held, rule }: { held: string[]; rule: string }) {
  for (const name of RULE_TOOLS)
    assert.equal(rule.includes(`\`${name}\``), held.includes(name), `${name}: named in the rule and held must agree`);
}

describe('discovery tools match the hosted protocol', () => {
  it('gives an ordinary hosted agent agent_search without its file adding it', async () => {
    const s = await surface({ taskTools: 'all' });
    assert.ok(s.held.includes('agent_search'));
    assert.ok(s.held.includes('marketplace_view'));
    assertNamesOnlyHeldTools(s);
    assert.match(s.rule, /you cannot post a request yourself/);
  });

  it('keeps consent before posting for a listed agent', async () => {
    const s = await surface({ taskTools: 'all', tools: LISTING_TOOLS });
    assertNamesOnlyHeldTools(s);
    assert.match(s.rule, /only after the person agrees/);
  });

  it('registers one agent_search when the agent brings its own discovery tools', async () => {
    const s = await surface({ taskTools: 'all', tools: [...DISCOVERY_TOOLS, ...LISTING_TOOLS] });
    assert.equal(s.held.filter((name) => name === 'agent_search').length, 1);
    assertNamesOnlyHeldTools(s);
    assert.ok(s.rule.includes(storeSearchBeforeDeclinePolicyFor(s.held)));
  });

  it('does not send a restricted agent to a tool it lacks, or let it report an empty search', async () => {
    for (const taskTools of ['none', ['task_set_result']]) {
      const s = await surface({ taskTools });
      assert.equal(s.held.includes('agent_search'), false);
      assert.equal(s.held.includes('marketplace_view'), false);
      assertNamesOnlyHeldTools(s);
      assert.match(s.rule, /did not check/);
      assert.match(s.rule, /never say that none exists/);
    }
  });

  it('keeps agent_search deferred and outside an assignment', async () => {
    assert.equal(isHostedDeferred('agent_search'), true);
    const agent = createAgent({ ...HOSTED, taskTools: 'all' });
    const tool = agent.toolManager.getTool('agent_search');
    const schema = tool?.schema.function.parameters as { required?: string[] };
    assert.equal(schema.required?.includes('taskId') ?? false, false);
  });

  it('tells the agent a failed search is not an empty one', async () => {
    assert.match((await surface({ taskTools: 'all' })).rule, /A search that fails is not an empty answer/);
  });
});
