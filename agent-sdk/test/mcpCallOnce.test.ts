/**
 * A hosted agent never sends an app call twice on its own.
 *
 * The app here is real HTTP and says nothing about which of its tools are safe
 * to repeat. It counts the calls it received and the changes it made.
 */
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createMcpAgent } from '../src/mcp/createMcpAgent.js';
import { callMcpToolOnce } from '../src/mcp/callMcpToolOnce.js';
import { ToolManager } from '../src/tools/ToolManager.js';
import { ToolOutcomeUnknownError } from '../src/tools/ToolOutcomeUnknownError.js';

type Frame = { id?: number; method: string; params?: { name?: string } };
type Reply = (res: ServerResponse, frame: Frame) => void;

let server: Server;
let base = '';
let lookups = 0;
let calls = 0;
let changes: string[] = [];
let onLookup: Reply | null = null;
let onCall: Reply;

const json = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};
const answered = (text: string): Reply => (res, frame) =>
  json(res, 200, { jsonrpc: '2.0', id: frame.id, result: { content: [{ type: 'text', text }] } });
const noConnection: Reply = (res) =>
  json(res, 403, { code: 'NO_USER_CONNECTION', message: 'The user has no connection' });
const accepted: Reply = (res, frame) =>
  json(res, 200, {
    jsonrpc: '2.0',
    id: frame.id,
    result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'app', version: '1' } },
  });

async function readFrame(req: IncomingMessage): Promise<Frame | null> {
  let body = '';
  for await (const chunk of req) body += String(chunk);
  return body ? (JSON.parse(body) as Frame) : null;
}

before(async () => {
  server = createServer((req, res) => {
    void readFrame(req).then((frame) => {
      if (req.method !== 'POST' || !frame) return void res.writeHead(405).end();
      if (frame.method === 'initialize') {
        lookups += 1;
        return (onLookup ?? accepted)(res, frame);
      }
      if (frame.method === 'tools/call') {
        calls += 1;
        return onCall(res, frame);
      }
      if (frame.id == null) return void res.writeHead(202).end();
      json(res, 404, { message: 'not here' });
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
});

beforeEach(() => {
  lookups = 0;
  calls = 0;
  changes = [];
  onLookup = null;
});

/** Makes the change, then answers as told. */
const changeThen = (reply: Reply): Reply => (res, frame) => {
  changes.push(frame.params?.name ?? '');
  reply(res, frame);
};

async function hostedAgent() {
  const { agent, closeMcp } = await createMcpAgent({
    transport: {
      type: 'ziggs-per-user',
      baseUrl: base,
      agentId: 'helper',
      operatorKey: 'op_k',
      serverUrl: 'https://app.example/mcp',
    },
    agentId: 'helper',
    operatorKey: 'op_k',
    name: 'Helper',
    description: 'works in an app',
    anthropicKey: 'sk-ant-test',
    toolSchema: ['add_row', 'list_rows'].map((name) => ({ name, description: name, inputSchema: { type: 'object' } })),
  });
  const tools = new ToolManager();
  tools.registerAll(agent.options.tools ?? []);
  return {
    run: (tool: string) => tools.executeTool(tool, {}, { senderId: 'user_a' }),
    closeMcp,
  };
}

/** Runs one tool on a fresh hosted agent. */
async function runOnce(tool: string): Promise<unknown> {
  const { run, closeMcp } = await hostedAgent();
  try {
    return await run(tool);
  } finally {
    await closeMcp();
  }
}

const isUnknown = (error: unknown): boolean => {
  const { type, message } = error as { type: string; message: string };
  assert.equal(type, 'tool_outcome_unknown');
  assert.match(message, /outcome of "add_row" is unknown/);
  assert.match(message, /may (still )?have happened/);
  assert.doesNotMatch(message, /failed/i);
  return true;
};

const lost: Array<[string, Reply]> = [
  ['the reply is dropped', (res) => res.destroy()],
  ['the reply is cut off', (res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.write('{"jsonrpc":');
    res.destroy();
  }],
  ['a server error comes back', (res) => json(res, 503, { message: 'try later' })],
  ['the reply is not one', (res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<p>hello</p>');
  }],
  ['the gateway says the outcome is unknown', (res, frame) =>
    json(res, 200, {
      jsonrpc: '2.0',
      id: frame.id,
      error: {
        code: -32020,
        message: 'The app gave no clear answer, so this change may still have happened.',
        data: { code: 'APP_CALL_UNKNOWN', outcome: 'unknown' },
      },
    })],
];
for (const [what, reply] of lost)
  test(`one call and one change when ${what}, and the outcome is unknown`, async () => {
    onCall = changeThen(reply);
    await assert.rejects(runOnce('add_row'), isUnknown);
    assert.deepEqual({ calls, changes }, { calls: 1, changes: ['add_row'] });
  });

test('one call and one change when no reply comes in time', async () => {
  onCall = changeThen(() => {});
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(base)));
  await assert.rejects(callMcpToolOnce(client, 'add_row', {}, { timeout: 100 }), ToolOutcomeUnknownError);
  await client.close();
  assert.deepEqual({ calls, changes }, { calls: 1, changes: ['add_row'] });
});

test('a connection that is missed once is looked up again, and the call goes once', async () => {
  onLookup = (res, frame) => (lookups === 1 ? noConnection : accepted)(res, frame);
  onCall = changeThen(answered('"added"'));
  assert.equal(await runOnce('add_row'), 'added');
  assert.deepEqual({ lookups, calls, changes }, { lookups: 2, calls: 1, changes: ['add_row'] });
});

test('a connection that is never found asks the user to connect, and calls nothing', async () => {
  onLookup = noConnection;
  assert.match(String(await runOnce('add_row')), /ACTION NEEDED/);
  assert.deepEqual({ lookups, calls }, { lookups: 3, calls: 0 });
});

test('a refused grant is not tried again, before or at the call', async () => {
  const revoked: Reply = (res) => json(res, 403, { code: 'GRANT_REVOKED', message: 'Grant is revoked' });
  onLookup = revoked;
  await assert.rejects(runOnce('add_row'), /failed: Grant is revoked/);
  assert.deepEqual({ lookups, calls }, { lookups: 1, calls: 0 });
  onLookup = null;
  onCall = revoked;
  await assert.rejects(runOnce('add_row'), /failed: Grant is revoked/);
  assert.equal(calls, 1);
});

test('an app that answers "no connection" after its change is not sent the call again', async () => {
  onCall = changeThen(noConnection);
  await assert.rejects(runOnce('add_row'), /The user has no connection/);
  assert.deepEqual({ calls, changes }, { calls: 1, changes: ['add_row'] });
});

test('a connection removed during a session asks the user to connect at the call', async () => {
  onCall = (res, frame) => {
    onLookup = noConnection;
    noConnection(res, frame);
  };
  assert.match(String(await runOnce('add_row')), /ACTION NEEDED/);
  assert.equal(calls, 1);
});

test('a session the server forgot is opened again for the next call', async () => {
  const { run, closeMcp } = await hostedAgent();
  onCall = (res) => json(res, 404, { message: 'Session not found' });
  await assert.rejects(run('list_rows'), /Session not found/);
  onCall = answered('["a"]');
  assert.deepEqual(await run('list_rows'), ['a']);
  assert.deepEqual({ lookups, calls }, { lookups: 2, calls: 2 });
  await closeMcp();
});

test('a read and an ordinary change answer as before, over one session', async () => {
  const { run, closeMcp } = await hostedAgent();
  onCall = answered('["a"]');
  assert.deepEqual(await run('list_rows'), ['a']);
  onCall = changeThen(answered('"added"'));
  assert.equal(await run('add_row'), 'added');
  assert.deepEqual({ lookups, calls, changes }, { lookups: 1, calls: 2, changes: ['add_row'] });
  await closeMcp();
});

test('an app that says no is a failure, not an unknown', async () => {
  onCall = (res, frame) => json(res, 200, { jsonrpc: '2.0', id: frame.id, error: { code: -32602, message: 'Bad row' } });
  await assert.rejects(runOnce('add_row'), /failed: .*Bad row/);
  assert.equal(calls, 1);
});
