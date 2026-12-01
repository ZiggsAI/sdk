import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { peopleCapability } from '../src/capabilities/discovery.js';
import { mcpDescription } from '../src/capabilities/mcpBriefs.js';
import type { CapabilityEnv } from '../src/capabilities/types.js';

const env: CapabilityEnv = { creds: { operatorKey: 'op_test', agentId: 'agent-a' }, surface: 'mcp' };

function serve(people: Array<{ userId: string; displayName: string }>): string[] {
  const urls: string[] = [];
  mock.method(globalThis, 'fetch', async (url: string) => {
    urls.push(String(url));
    return new Response(JSON.stringify({ success: true, results: [], people }), { status: 200 });
  });
  return urls;
}

describe('people', () => {
  afterEach(() => mock.restoreAll());

  it('finds teammates by name, as names and ids', async () => {
    const urls = serve([{ userId: 'ana', displayName: 'Ana Ribeiro' }]);
    const result = await peopleCapability.handler({ name: ' Ana ' }, env) as { people: unknown[] };
    assert.deepEqual(result.people, [{ id: 'ana', name: 'Ana Ribeiro' }]);
    assert.match(urls[0] ?? '', /\/agents\/search\?q=Ana/);
  });

  it('says when no teammate matches, and needs a name', async () => {
    serve([]);
    const none = await peopleCapability.handler({ name: 'Bruno' }, env) as { people: unknown[]; note?: string };
    assert.deepEqual(none.people, []);
    assert.match(none.note ?? '', /No teammate's name matches "Bruno"/);
    await assert.rejects(peopleCapability.handler({ name: ' ' }, env), /name is required/);
  });

  it('says on the tool that it finds teammates by name, and that it only reads', () => {
    const text = mcpDescription('ziggs_people', 'read-only');
    assert.match(text, /by name/);
    assert.match(text, /Read-only/);
  });
});
