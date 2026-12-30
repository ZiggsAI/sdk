import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import {
  agentSearchCapability,
  findArtifactsCapability,
  foldSearchTextArgs,
  peopleCapability,
  pickSearchText,
  reachSearchCapability,
} from '../src/capabilities/index.js';
import type { CapabilityEnv } from '../src/capabilities/types.js';

const env: CapabilityEnv = {
  surface: 'sdk',
  creds: { operatorKey: 'ok', agentId: 'agent-1' },
};

describe('pickSearchText / foldSearchTextArgs', () => {
  it('prefers q, then query, then name', () => {
    assert.equal(pickSearchText({ q: ' a ', query: 'b' }), 'a');
    assert.equal(pickSearchText({ query: ' meeting ' }), 'meeting');
    assert.equal(pickSearchText({ name: 'Ana' }), 'Ana');
  });

  it('folds aliases onto q and drops them', () => {
    assert.deepEqual(foldSearchTextArgs({ query: 'notes', limit: 3 }), {
      q: 'notes',
      limit: 3,
    });
    assert.deepEqual(foldSearchTextArgs({ name: 'Ana' }), { q: 'Ana' });
    assert.deepEqual(foldSearchTextArgs({ q: 'keep', query: 'drop' }), {
      q: 'keep',
    });
  });
});

describe('search capabilities accept q, query, and name', () => {
  afterEach(() => mock.restoreAll());

  it('agent_search reads query the same as q', async () => {
    const urls: string[] = [];
    mock.method(globalThis, 'fetch', async (url: string) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ success: true, agents: [], people: [] }), {
        status: 200,
      });
    });
    await agentSearchCapability.handler({ query: 'newsletter' }, env);
    await agentSearchCapability.handler({ q: 'newsletter' }, env);
    assert.match(urls[0] ?? '', /q=newsletter/);
    assert.match(urls[1] ?? '', /q=newsletter/);
  });

  it('people reads name and query the same as q', async () => {
    const urls: string[] = [];
    mock.method(globalThis, 'fetch', async (url: string) => {
      urls.push(String(url));
      return new Response(
        JSON.stringify({
          success: true,
          agents: [],
          people: [{ userId: 'u1', displayName: 'Ana' }],
        }),
        { status: 200 },
      );
    });
    const byName = (await peopleCapability.handler({ name: 'Ana' }, env)) as {
      people: unknown[];
    };
    const byQuery = (await peopleCapability.handler({ query: 'Ana' }, env)) as {
      people: unknown[];
    };
    const byQ = (await peopleCapability.handler({ q: 'Ana' }, env)) as {
      people: unknown[];
    };
    assert.equal(byName.people.length, 1);
    assert.equal(byQuery.people.length, 1);
    assert.equal(byQ.people.length, 1);
    assert.ok(urls.every((u) => /q=Ana/.test(u)));
  });

  it('reach_search and artifact_find accept query', async () => {
    const urls: string[] = [];
    mock.method(globalThis, 'fetch', async (url: string) => {
      urls.push(String(url));
      if (String(url).includes('/reach/search')) {
        return new Response(JSON.stringify({ how: 'words', items: [], tasks: [], files: [] }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ artifacts: [], coverage: {} }), { status: 200 });
    });
    await reachSearchCapability.handler({ query: 'plan' }, env);
    await findArtifactsCapability.handler({ query: 'brief' }, env);
    assert.ok(urls.some((u) => u.includes('/reach/search') && u.includes('q=plan')));
    assert.ok(urls.some((u) => u.includes('/artifacts/find') && u.includes('q=brief')));
  });
});
