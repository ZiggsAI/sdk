const WAKE_LANE_HEADER = 'X-Ziggs-Lane';
import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { type Creds, withWorkExecutionId } from '@ziggs-ai/api-client';
import {
  mcpGatewayDoor,
  resolveMcpGatewayTarget,
  setMcpGatewayRunnerForTests,
} from '../src/mcpConnectionTools.js';

/**
 * The door ziggs_app_list and ziggs_app_call use for an app that is an MCP
 * server: the gateway (`/connections/:id/mcp`), not the named-connector proxy.
 */
describe('the MCP gateway door', () => {
  afterEach(() => {
    setMcpGatewayRunnerForTests(null);
  });

  it('resolveMcpGatewayTarget points at /connections/:id/mcp with grant header', () => {
    const t = resolveMcpGatewayTarget({
      connectionId: 'con_1',
      grantId: 'cgr_1',
      operatorKey: 'op',
      agentId: 'agent-1',
      baseUrl: 'https://api.example.test',
    });
    assert.equal(
      t.url.toString(),
      'https://api.example.test/connections/con_1/mcp',
    );
    assert.equal(t.headers.authorization, 'Bearer op');
    assert.equal(t.headers['x-agent-id'], 'agent-1');
    assert.equal(t.headers['x-grant-id'], 'cgr_1');
  });

  it('carries the selected execution into the remote MCP gateway', async () => {
    await withWorkExecutionId('xec_work', async () => {
      const target = resolveMcpGatewayTarget({ connectionId: 'con_1', grantId: 'cgr_1', operatorKey: 'op', agentId: 'agent-1', baseUrl: 'https://api.example.test' });
      assert.equal(target.headers['X-Ziggs-Execution'], 'xec_work');
      assert.equal(target.headers[WAKE_LANE_HEADER], undefined);
    });
  });

  it('omits the lane header when the wake has no lane', () => {
    const t = resolveMcpGatewayTarget({
      connectionId: 'con_1',
      grantId: 'cgr_1',
      operatorKey: 'op',
      agentId: 'agent-1',
      baseUrl: 'https://api.example.test',
    });
    assert.ok(!(WAKE_LANE_HEADER in t.headers));
  });

  it('lists tools with their parameters through the gateway runner', async () => {
    let saw: { url: string; grantId: string } | null = null;
    setMcpGatewayRunnerForTests(async (target, run) => {
      saw = { url: target.url.toString(), grantId: target.headers['x-grant-id']! };
      const fake = {
        listTools: async () => ({
          tools: [
            { name: 'list_issues', description: 'list', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } },
            { name: 'bare' },
          ],
        }),
      };
      return run(fake as unknown as Client);
    });

    const tools = await mcpGatewayDoor({ operatorKey: 'op', agentId: 'agent-1' } as unknown as Creds).listTools(
      'con_1',
      'cgr_1',
    );
    assert.ok(saw);
    assert.match(saw!.url, /\/connections\/con_1\/mcp$/);
    assert.equal(saw!.grantId, 'cgr_1');
    assert.deepEqual(tools, [
      { name: 'list_issues', description: 'list', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } },
      { name: 'bare', description: null, inputSchema: null },
    ]);
  });

  it('forwards a call, tool and arguments, through the gateway runner', async () => {
    let called: { name: string; arguments: unknown } | null = null;
    setMcpGatewayRunnerForTests(async (_target, run) => {
      const fake = {
        callTool: async (req: { name: string; arguments?: unknown }) => {
          called = req as { name: string; arguments: unknown };
          return { content: [{ type: 'text', text: 'ok' }] };
        },
      };
      return run(fake as unknown as Client);
    });

    const result = await mcpGatewayDoor({ operatorKey: 'op', agentId: 'agent-1' } as unknown as Creds).callTool(
      'con_1',
      'cgr_1',
      'list_issues',
      { team: 'core' },
    );
    assert.deepEqual(called, { name: 'list_issues', arguments: { team: 'core' } });
    assert.deepEqual(result, { content: [{ type: 'text', text: 'ok' }] });
  });
});
