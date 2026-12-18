/**
 * The hosted protocol tells an agent to file a person's yes as a card.
 * The tools it names and the tools the agent holds must be the same ones.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createAgent } from '../src/Agent.js';
import { claudeSdkProtocolFor } from '../src/brain/claudeSdkProtocol.js';
import { ACCESS_CARD_POLICY } from '../src/accessCardPolicy.js';
import { isHostedDeferred } from '../src/brain/hostedToolSurface.js';
import { accessRequestTool } from '../src/platform/tools/tier2/contextTools.js';
import { toolName } from '../src/tools/defineTool.js';

const HOSTED = {
  cognition: 'claude-sdk' as const,
  anthropicKey: 'sk-ant-test',
  operatorKey: 'op-key',
  agentId: 'hosted-agent',
  description: 'A hosted agent',
};

const NAMED_WHEN_HELD = ['access_request', 'app_list', 'app_call'];

async function surface(options: Record<string, unknown> = {}) {
  const agent = createAgent({ ...HOSTED, ...options });
  const held = (await agent.toolManager.getAvailableTools()).map((t) => toolName(t) ?? '');
  const protocol = claudeSdkProtocolFor(held);
  return { held, protocol };
}

function assertNamedToolsAreHeld(protocol: string, held: string[]) {
  for (const name of NAMED_WHEN_HELD) {
    const named = protocol.includes(`\`${name}\``);
    assert.equal(
      named,
      held.includes(name),
      `${name}: named in the protocol (${named}) and held (${held.includes(name)}) must agree`,
    );
  }
}

describe('access_request matches the hosted protocol', () => {
  it('gives an ordinary hosted agent access_request without its file adding it', async () => {
    const s = await surface({ taskTools: 'all' });
    assert.ok(s.held.includes('access_request'));
    assertNamedToolsAreHeld(s.protocol, s.held);
    assert.match(s.protocol, /File it with `access_request`/);
    assert.match(s.protocol, /it waits on their card/);
  });

  it('registers one access_request when the agent brings its own', async () => {
    const s = await surface({ taskTools: 'all', tools: [accessRequestTool] });
    assert.equal(s.held.filter((name) => name === 'access_request').length, 1);
    assertNamedToolsAreHeld(s.protocol, s.held);
  });

  it('does not tell a restricted agent to file a card, or that one exists', async () => {
    const protocol = claudeSdkProtocolFor(['message_send', 'task_set_result']);
    assert.equal(protocol.includes('`access_request`'), false);
    assert.match(protocol, /you have no way to file a card/);
    assert.match(protocol, /Never say a card or an approval exists/);
    assert.match(protocol, /never treat a missing tool as a refusal/);
    assert.doesNotMatch(protocol, /`app_list`/);
    assert.doesNotMatch(protocol, /`app_call`/);
  });

  it('names app_list and app_call as loaded only when the agent holds them', async () => {
    const without = claudeSdkProtocolFor(['message_send', 'access_request']);
    assert.doesNotMatch(without, /loaded with their full schemas are[^\n]*`app_list`/);
    assert.doesNotMatch(without, /loaded with their full schemas are[^\n]*`app_call`/);
    const withApps = claudeSdkProtocolFor(['message_send', 'app_list', 'app_call']);
    assert.match(withApps, /loaded with their full schemas are[^\n]*`app_list`/);
    assert.match(withApps, /loaded with their full schemas are[^\n]*`app_call`/);
  });

  it('keeps access_request deferred and outside an assignment', async () => {
    assert.equal(isHostedDeferred('access_request'), true);
    const agent = createAgent({ ...HOSTED, taskTools: 'all' });
    const tool = agent.toolManager.getTool('access_request');
    const schema = tool?.schema.function.parameters as { required?: string[] };
    assert.equal(schema.required?.includes('taskId') ?? false, false);
  });

  it('the full protocol is the card rule for an agent that holds the tool', () => {
    assert.equal(ACCESS_CARD_POLICY.includes('`access_request`'), true);
    assert.match(ACCESS_CARD_POLICY, /A yes typed in chat records no approval/);
  });
});
