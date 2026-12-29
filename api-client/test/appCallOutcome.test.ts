/**
 * An app call whose answer is lost is told to the agent as "may have
 * happened", by `app_call` as well. A refusal stays a refusal.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { appCallCapability } from '../src/capabilities/apps.js';
import { sendAppCallOnce, ToolOutcomeUnknownError } from '../src/appCallOutcome.js';
import type { CapabilityEnv, McpGatewayDoor } from '../src/capabilities/types.js';

let server: Server;
let base = '';
let sent = 0;
let kind: 'connector' | 'mcp' = 'connector';
let onCall: (res: ServerResponse) => void;

const json = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};

before(async () => {
  server = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      if (req.url?.includes('/connections/apps'))
        return json(res, 200, { apps: [{ app: 'con_a', grantId: 'cgr_a', name: 'crm', kind, provider: 'crm', givenBy: null, heldBy: 'you' }] });
      sent += 1;
      onCall(res);
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  server.closeAllConnections();
  server.close();
});

async function call(answer: typeof onCall, mcpGateway?: McpGatewayDoor): Promise<Error & { code?: string }> {
  sent = 0;
  kind = mcpGateway ? 'mcp' : 'connector';
  onCall = answer;
  const env = { creds: { operatorKey: 'op_test', agentId: 'agent_7' }, baseUrl: base, surface: 'sdk', mcpGateway } as CapabilityEnv;
  return appCallCapability.handler({ app: 'crm', tool: 'leads.create', args: {} }, env).then(
    () => assert.fail('the call should not have succeeded'),
    (e) => e as Error,
  );
}

const lost: Record<string, (res: ServerResponse) => void> = {
  'the reply never comes': (res) => void res.socket?.destroy(),
  'the reply is cut off': (res) => {
    res.writeHead(200, { 'content-length': '500' });
    res.write('{"result":');
    setTimeout(() => res.socket?.destroy(), 20);
  },
  'something in front of Ziggs gives up': (res) => {
    res.writeHead(504, { 'content-type': 'text/html' });
    res.end('<html>504 Gateway Time-out</html>');
  },
  'Ziggs says the app gave no clear answer': (res) =>
    json(res, 502, { error: 'The app gave no clear answer, so this change may still have happened.', code: 'APP_CALL_UNKNOWN' }),
};
for (const [name, answer] of Object.entries(lost))
  test(`${name}: the call may have happened, and went once`, async () => {
    const error = await call(answer);
    assert.ok(error instanceof ToolOutcomeUnknownError, String(error));
    assert.match(error.message, /may (still )?have happened/);
    assert.equal(error.code, 'APP_CALL_UNKNOWN');
    assert.equal(sent, 1);
  });

const answered: Record<string, [number, unknown]> = {
  'the app refuses': [400, { error: 'Provider returned 400: closed' }],
  'Ziggs fails and says so': [500, { error: 'Internal server error' }],
};
for (const [name, [status, body]] of Object.entries(answered))
  test(`${name}: a plain failure`, async () => {
    const error = await call((res) => json(res, status, body));
    assert.ok(!(error instanceof ToolOutcomeUnknownError));
    assert.match(error.message, /^App call failed: /);
  });

test('an MCP app: a lost reply keeps its meaning through app_call', async () => {
  const gateway = {
    listTools: async () => [],
    callTool: (_app: string, _grant: string, tool: string) =>
      sendAppCallOnce(tool, async () => {
        throw new TypeError('fetch failed', { cause: Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }) });
      }),
  } as McpGatewayDoor;
  assert.ok((await call(() => {}, gateway)) instanceof ToolOutcomeUnknownError);
});

test('a connection that was never made sent nothing, so it is a failure', async () => {
  const refused = new TypeError('fetch failed', { cause: Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }) });
  await assert.rejects(sendAppCallOnce('t', async () => { throw refused; }), (e) => e === refused);
});
