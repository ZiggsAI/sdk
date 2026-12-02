import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createZiggsMcpServer } from '../src/server.js';
import {
  PAGE_CARD_HTML,
  PAGE_CARD_MIME,
  PAGE_CARD_URI,
} from '../src/pageCard.js';
import type { ZiggsMcpConfig } from '../src/config.js';

const claims = (extra: Record<string, unknown>) =>
  `e30.${Buffer.from(JSON.stringify({ type: 'operator', keyId: 'key', ownerId: 'owner', ...extra })).toString('base64url')}.test`;
const connectionKey = claims({ connectionClientId: 'client', issuedVia: 'mcp_oauth' });

const html = '<!DOCTYPE html><html><body><p id="status">Open this as a page to use it</p></body></html>';
const message = {
  messageId: 'msg_page',
  rootMessageId: 'msg_page',
  timestamp: '2026-12-02T00:00:00.000Z',
  content: { text: 'Weekly tasks' },
  sender: { ref: 'agent-poster', name: 'Poster', kind: 'agent', isSelf: false, faceId: 'agent-poster', image: null },
  readers: [],
  recipients: [],
  relationships: {},
  mandate: null,
  intent: 'fyi',
  request: null,
  page: { kind: 'artifact', id: 'art_page', sha256: 'a'.repeat(64) },
};

async function connect() {
  const server = createZiggsMcpServer({ operatorKey: connectionKey, agentId: '', instanceId: 'test-host' }, {
    directConnection: false, debugTools: false,
  } as ZiggsMcpConfig);
  const [ct, st] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'Claude', version: 'test' });
  await Promise.all([server.connect(st), client.connect(ct)]);
  return client;
}

function json(path: string, body: unknown, status = 200) {
  return { path, body, status };
}

function mockBackend(routes: Array<{ path: string; body: unknown; status?: number }>) {
  const calls: string[] = [];
  mock.method(globalThis, 'fetch', async (input: unknown, init?: { method?: string; body?: string }) => {
    const url = new URL(String(input));
    const path = url.pathname;
    calls.push(`${init?.method ?? 'GET'} ${path}`);
    if (path.endsWith('/connection-notices'))
      return new Response(JSON.stringify({ notices: [], assistantConnection: true }));
    if (path.endsWith('/oauth/workspaces'))
      return new Response(JSON.stringify({ person: { id: 'person-1' }, workspaces: [{ orgId: 'org-1', name: 'Team', agentId: 'assistant-1' }] }));
    const hit = routes.find((row) => path.endsWith(row.path) || path.includes(row.path));
    if (hit) return new Response(JSON.stringify(hit.body), { status: hit.status ?? 200 });
    return new Response('{}', { status: 404 });
  });
  return calls;
}

afterEach(() => mock.restoreAll());

describe('a page in the chat (MCP Apps)', () => {
  it('lists ziggs_page_show on the remote door, linked to its view, read-only', async () => {
    const client = await connect();
    try {
      const { tools } = await client.listTools();
      const tool = tools.find((t) => t.name === 'ziggs_page_show');
      assert.ok(tool, 'listed natively');
      assert.deepEqual(tool._meta, { ui: { resourceUri: PAGE_CARD_URI } });
      assert.equal(tool.annotations?.readOnlyHint, true);
      assert.equal(tool.annotations?.destructiveHint, false);
    } finally { await client.close(); }
  });

  it('serves the view as an MCP Apps resource that does not load anything from outside', async () => {
    const client = await connect();
    try {
      const read = await client.readResource({ uri: PAGE_CARD_URI });
      const [content] = read.contents as Array<{ uri: string; mimeType: string; text: string }>;
      assert.equal(content.uri, PAGE_CARD_URI);
      assert.equal(content.mimeType, PAGE_CARD_MIME);
      assert.equal(content.text, PAGE_CARD_HTML);
      assert.doesNotMatch(content.text, /<(script|link|img)[^>]+(src|href)=/i);
      assert.doesNotMatch(content.text, /innerHTML|insertAdjacentHTML|document\.write/);
      for (const method of ['ui/initialize', 'ui/notifications/initialized', 'ui/notifications/tool-result', 'ui/notifications/size-changed', 'tools/call'])
        assert.ok(content.text.includes(method), method);
      assert.ok(content.text.includes('ziggs-page-v1'));
      assert.ok(content.text.includes('ziggs_message_send'));
      assert.ok(content.text.includes('ziggs_task_list'));
      assert.ok(content.text.includes('assignedTo: filters.assignedTo || filters.assigneeId'));
      assert.doesNotMatch(
        content.text,
        /callTool\("ziggs_task_list", \{[^}]*\bassigneeId:/,
        'ziggs_task_list rejects assigneeId; the view must send assignedTo',
      );
      assert.ok(content.text.includes('orgId: page.viewer'));
      assert.ok(content.text.includes('formEntry'));
      assert.ok(content.text.includes('Filled in '));
      assert.ok(content.text.includes('replyToMessageId'));
      assert.doesNotMatch(content.text, /ui\/open-link/);
      const start = content.text.indexOf('<script>');
      const end = content.text.lastIndexOf('</script>');
      assert.ok(start >= 0 && end > start);
      const inner = content.text.slice(start + '<script>'.length, end);
      assert.equal(
        inner.toLowerCase().includes('</script>'),
        false,
        'an inner close tag ends the host script, so the view stops at Opening page…',
      );
    } finally { await client.close(); }
  });

  it('opens the message that carries the page and returns its HTML for the view', async () => {
    const calls = mockBackend([
      json('/messaging/messages/msg_page', message),
      json('/context/open', { outcome: 'ok', ref: { kind: 'artifact', id: 'art_page' }, access: { summary: 'Read available.' }, workContext: { executionContextId: null }, page: { type: 'artifact', via: { kind: 'artifact', id: 'art_page' }, items: [{ text: html }], hasMore: false, nextCursor: null } }),
      json('/context/callers', { principalId: 'person-1', activeOrgId: 'org-1', holders: [], preJoinWorkspaces: [], session: { user: { id: 'person-1', username: 'Ada' } }, workspaces: { orgs: [{ orgId: 'org-1', name: 'Team' }], activeOrgId: 'org-1' }, ownedAgents: { agents: [] } }),
    ]);
    const client = await connect();
    try {
      const result = await client.callTool({ name: 'ziggs_page_show', arguments: { ref: 'msg_page' } });
      assert.notEqual(result.isError, true);
      assert.ok(calls.some((c) => c.includes('/messaging/messages/msg_page')));
      assert.ok(calls.some((c) => c.includes('/context/open')));
      const text = (result.content as Array<{ text: string }>)[0].text;
      assert.match(text, /Weekly tasks/);
      const card = result.structuredContent as { html: string; artifactId: string; authorId: string; viewer: { principalId: string } };
      assert.equal(card.html, html);
      assert.equal(card.artifactId, 'art_page');
      assert.equal(card.authorId, 'agent-poster');
      assert.equal(card.viewer.principalId, 'person-1');
    } finally { await client.close(); }
  });

  it('accepts the page address', async () => {
    mockBackend([
      json('/messaging/messages/msg_page', message),
      json('/context/open', { outcome: 'ok', ref: { kind: 'artifact', id: 'art_page' }, access: { summary: 'ok' }, workContext: { executionContextId: null }, page: { type: 'artifact', via: { kind: 'artifact', id: 'art_page' }, items: [{ text: html }], hasMore: false, nextCursor: null } }),
      json('/context/callers', { principalId: 'person-1', activeOrgId: 'org-1', holders: [], preJoinWorkspaces: [], session: { user: { id: 'person-1' } }, workspaces: { orgs: [], activeOrgId: 'org-1' }, ownedAgents: { agents: [] } }),
    ]);
    const client = await connect();
    try {
      const result = await client.callTool({ name: 'ziggs_page_show', arguments: { ref: '/pages/msg_page' } });
      assert.notEqual(result.isError, true);
      const card = result.structuredContent as { rootMessageId: string };
      assert.equal(card.rootMessageId, 'msg_page');
    } finally { await client.close(); }
  });

  it('refuses a message that carries no page', async () => {
    mockBackend([
      json('/messaging/messages/msg_talk', { ...message, messageId: 'msg_talk', rootMessageId: 'msg_talk', page: null, content: { text: 'hello' } }),
    ]);
    const client = await connect();
    try {
      const result = await client.callTool({ name: 'ziggs_page_show', arguments: { ref: 'msg_talk' } });
      assert.equal(result.isError, true);
      const text = (result.content as Array<{ text: string }>)[0].text;
      assert.match(text, /does not carry a page/i);
    } finally { await client.close(); }
  });
});
