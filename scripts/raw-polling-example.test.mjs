/**
 * Runs examples/raw-polling-agent.mjs as a developer would, against a local
 * server that refuses inbox calls with no X-Ziggs-Instance the way the API does.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const example = fileURLToPath(new URL('../examples/raw-polling-agent.mjs', import.meta.url));

async function readBody(req) {
  let text = '';
  for await (const chunk of req) text += chunk;
  return text ? JSON.parse(text) : null;
}

/** Run the example until it has acked `polls` times; answer what it sent. */
async function runExample({ polls, env = {} }) {
  const calls = [];
  let finish;
  const done = new Promise((resolve) => (finish = resolve));
  const server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://local');
    const call = {
      path: `${req.method} ${pathname}`,
      instance: req.headers['x-ziggs-instance'],
      execution: req.headers['x-ziggs-execution'],
      authorization: req.headers.authorization,
      body: await readBody(req),
    };
    calls.push(call);
    const answer = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (pathname.startsWith('/inbox') && !call.instance?.trim()) {
      answer(400, { code: 'INBOX_HOST_REQUIRED', error: 'X-Ziggs-Instance is required' });
      return finish();
    }
    if (call.path === 'GET /inbox') {
      return answer(200, {
        ackTo: 'cursor-1',
        deliveries: [
          {
            kind: 'message',
            assigneeId: 'agent-1',
            receiptId: 'assignment-1',
            resourceId: 'msg-1',
            executionContext: { contextId: 'ctx-1' },
          },
        ],
      });
    }
    if (call.path === 'GET /messaging/messages/msg-1') {
      return answer(200, { content: { text: 'please look at this' } });
    }
    if (call.path === 'POST /inbox/ack') {
      answer(200, { ackedUpTo: 'cursor-1' });
      if (calls.filter((c) => c.path === call.path).length >= polls) finish();
      return;
    }
    answer(404, { error: 'not part of this example' });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const { ZIGGS_INSTANCE_ID: _inherited, ...parentEnv } = process.env;
  const child = spawn(process.execPath, [example], {
    env: {
      ...parentEnv,
      ZIGGS_OPERATOR_KEY: 'test-key',
      ZIGGS_BACKEND_URL: `http://127.0.0.1:${server.address().port}`,
      POLL_INTERVAL_MS: '10',
      ...env,
    },
  });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));
  const exited = once(child, 'exit');
  let timer;
  try {
    await Promise.race([
      done,
      exited.then(() => Promise.reject(new Error(`the example stopped early:\n${output}`))),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`the example never acked:\n${output}`)), 15_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    child.kill();
    await exited;
    server.closeAllConnections();
    server.close();
  }
  return { calls, output };
}

const inboxCalls = (calls) => calls.filter((call) => call.path.includes('/inbox'));

test('every inbox read and ack names the same process, across two polls', async () => {
  const { calls, output } = await runExample({ polls: 2 });
  const inbox = inboxCalls(calls);
  assert.deepEqual(
    inbox.slice(0, 4).map((call) => call.path),
    ['GET /inbox', 'POST /inbox/ack', 'GET /inbox', 'POST /inbox/ack'],
    output,
  );
  const [first] = inbox;
  assert.ok(first.instance.trim());
  assert.ok(first.instance.length <= 64, 'the API refuses a longer value');
  for (const call of inbox) assert.equal(call.instance, first.instance);
  for (const call of calls) assert.equal(call.authorization, 'Bearer test-key');
});

test('two processes get two names, and ZIGGS_INSTANCE_ID pins one', async () => {
  const [a, b, pinned] = await Promise.all([
    runExample({ polls: 1 }),
    runExample({ polls: 1 }),
    runExample({ polls: 1, env: { ZIGGS_INSTANCE_ID: 'my-agent-1' } }),
  ]);
  assert.notEqual(inboxCalls(a.calls)[0].instance, inboxCalls(b.calls)[0].instance);
  for (const call of inboxCalls(pinned.calls)) assert.equal(call.instance, 'my-agent-1');
});

test('printing a request does not mark it handled', async () => {
  const { calls, output } = await runExample({ polls: 2 });
  assert.match(output, /\[message\] please look at this/);
  const read = calls.find((call) => call.path.startsWith('GET /messaging/messages/'));
  assert.equal(read.execution, 'ctx-1', 'the message is read inside its own work context');
  for (const call of calls.filter((c) => c.path === 'POST /inbox/ack')) {
    assert.deepEqual(call.body, { upTo: 'cursor-1', handledDeliveryIds: [] });
  }
});
