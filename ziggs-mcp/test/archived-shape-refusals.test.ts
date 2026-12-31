import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createZiggsMcpServer } from '../src/server.js';
import type { ZiggsMcpConfig } from '../src/config.js';
import { callZiggsTool, callText } from './support/surface.js';

/**
 * Archived invitation follow-through refusals (ZIG-2697 evidence) for the four
 * searches and message_send. After the search-text fold and callTool example
 * patch: alias searches are accepted; malformed sends still refuse, with a
 * usable example, and never hit the network.
 */
const ARCHIVED: Array<{ name: string; arguments: Record<string, unknown> }> = [
  { name: 'ziggs_reach_search', arguments: { query: 'Cleo Globex integration' } },
  { name: 'ziggs_artifact_find', arguments: { query: 'Cleo' } },
  { name: 'ziggs_artifact_find', arguments: { query: 'Friday' } },
  { name: 'ziggs_people', arguments: { query: 'Cleo' } },
  { name: 'ziggs_agent_search', arguments: { q: 'Cleo' } },
  { name: 'ziggs_reach_search', arguments: { query: 'integration Friday Cleo' } },
  { name: 'ziggs_message_send', arguments: {} },
  { name: 'ziggs_people', arguments: { query: 'Cleo' } },
  { name: 'ziggs_message_send', arguments: { command: {} } },
  { name: 'ziggs_agent_search', arguments: { q: 'Cleo' } },
  {
    name: 'ziggs_message_send',
    arguments: {
      command: {
        operationId: 'ask-cleo-friday-1',
        content: {},
        audience: {},
        deliveries: {},
        intent: 'request',
      },
    },
  },
  { name: 'ziggs_reach_search', arguments: { query: 'integration Friday Cleo' } },
  {
    name: 'ziggs_message_send',
    arguments: {
      command: {
        operationId: 'ada-cleo-friday-q-20261227-1',
        content: { text: 'x' },
        audience: {},
        deliveries: {},
        intent: 'request',
      },
    },
  },
  { name: 'ziggs_message_send', arguments: { command: {} } },
];

for (const host of ['Claude', 'compact'] as const) {
  test(`${host}: archived search aliases run; malformed sends refuse with an example`, async (t) => {
    t.after(() => mock.restoreAll());
    const fetches: string[] = [];
    mock.method(globalThis, 'fetch', async (url: unknown) => {
      fetches.push(String(url));
      const href = String(url);
      if (href.includes('/agents/search')) {
        return new Response(JSON.stringify({ success: true, agents: [], people: [] }));
      }
      if (href.includes('/reach/search')) {
        return new Response(JSON.stringify({ how: 'words', items: [], tasks: [], files: [] }));
      }
      if (href.includes('/artifacts/find')) {
        return new Response(JSON.stringify({ artifacts: [], coverage: {} }));
      }
      return new Response(JSON.stringify({}), { status: 404 });
    });

    const deviceKey = `header.${Buffer.from(JSON.stringify({ type: 'operator', keyId: 'key', ownerId: 'owner', boundAgentId: 'assistant', issuedVia: 'device_code' })).toString('base64url')}.test`;
    const server = createZiggsMcpServer(
      { operatorKey: host === 'compact' ? 'op' : deviceKey, agentId: 'assistant' },
      { directConnection: host === 'compact', debugTools: false } as ZiggsMcpConfig,
    );
    const [ct, st] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: host, version: 'test' });
    await Promise.all([server.connect(st), client.connect(ct)]);
    t.after(async () => {
      await client.close();
      await server.close();
    });

    let searchOk = 0;
    let sendRefusedWithExample = 0;
    const fetchBeforeSends = fetches.length;

    for (const row of ARCHIVED) {
      const before = fetches.length;
      const result = await callZiggsTool(client, row.name, row.arguments);
      const text = callText(result);
      if (row.name === 'ziggs_message_send') {
        assert.equal((result as { isError?: boolean }).isError, true, text);
        assert.match(text, /Example:/);
        assert.equal(fetches.length, before, 'malformed send must not hit the network');
        sendRefusedWithExample += 1;
      } else {
        assert.doesNotMatch(text, /Unknown parameter/);
        assert.doesNotMatch(text, /Input validation error/);
        assert.notEqual((result as { isError?: boolean }).isError, true, text);
        searchOk += 1;
      }
    }

    assert.equal(searchOk, 9);
    assert.equal(sendRefusedWithExample, 5);
    assert.ok(fetches.length > fetchBeforeSends);
  });
}
