/**
 * Runs examples/word-count-agent/agent.ts as a developer would, against a local
 * server that hands it tasks. No model key is set.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const example = fileURLToPath(new URL('../examples/word-count-agent/agent.ts', import.meta.url));
const AGENT = 'agent-1';

async function readBody(req) {
  let text = '';
  for await (const chunk of req) text += chunk;
  return text ? JSON.parse(text) : null;
}

const task = (taskId, description, extra = {}) =>
  ({ taskId, description, agreementId: null, assigneeId: AGENT, state: 'active', control: null, ...extra });

/**
 * Hand the example one inbox of tasks and answer what it did. `unreadable`
 * tasks are refused with 403; `saveStatus` is what saving a result answers.
 */
async function runExample(tasks, { unreadable = [], saveStatus = 200, until }) {
  const rows = new Map(tasks.map((t) => [t.taskId, { ...t }]));
  const seen = { saved: [], handled: [], refused: [], output: '', other: [] };
  let finish;
  const done = new Promise((resolve) => (finish = resolve));
  const check = () => until(seen) && finish();

  const server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://local');
    const path = `${req.method} ${pathname}`;
    const body = await readBody(req);
    const answer = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    if (path === 'GET /inbox') {
      const waiting = tasks.filter((t) => !seen.handled.includes(`receipt-${t.taskId}`));
      if (!waiting.length) await new Promise((r) => setTimeout(r, 200));
      return answer(200, {
        asOf: '2030-01-01T00:00:00.000Z',
        ackTo: 'cursor-1',
        deliveries: waiting.map((t) => ({
          kind: 'task-state', resourceId: t.taskId, receiptId: `receipt-${t.taskId}`, assigneeId: AGENT,
          action: { kind: 'task', id: t.taskId }, actionState: 'ready', ts: '2030-01-01T00:00:00.000Z',
        })),
        tasksAwaitingMe: [], chats: [], proposalsAwaitingMe: [], connectionRequestsAwaitingMe: [],
      });
    }
    if (path === 'POST /inbox/ack') {
      seen.handled.push(...(body?.handledDeliveryIds ?? []));
      answer(200, { ackedUpTo: 'cursor-1' });
      return check();
    }
    // Before working on a task the SDK asks for its work context, then holds it while it works.
    if (path === 'POST /execution/prepare') {
      if (unreadable.includes(body.id)) {
        seen.refused.push(body.id);
        answer(403, { code: 'RESOURCE_NOT_ACCESSIBLE', message: 'no access' });
        return check();
      }
      return answer(200, { contextId: `ctx-${body.id}`, actorId: AGENT, agreementId: null, taskId: body.id });
    }
    if (pathname.startsWith('/execution/')) {
      const taskId = String(req.headers['x-ziggs-execution']).replace('ctx-', '');
      return answer(200, { contextId: body?.contextId ?? `ctx-${taskId}`, attemptId: 'try-1', actorId: AGENT, agreementId: null, taskId });
    }
    const [, id, state] = /^\/tasks\/([^/]+)(\/state)?$/.exec(pathname) ?? [];
    const row = rows.get(id);
    if (row && !state && req.method === 'GET') {
      return answer(200, row);
    }
    if (row && state && req.method === 'PATCH') {
      seen.saved.push({ taskId: id, ...body });
      if (saveStatus === 200) Object.assign(row, { state: body.state, result: body.result });
      answer(saveStatus, saveStatus === 200 ? { ...row } : { message: 'not now' });
      return check();
    }
    seen.other.push(path);
    answer(404, { message: 'not part of this example' });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const child = spawn(process.execPath, ['--import', 'tsx', example], {
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      ZIGGS_AGENT_ID: AGENT,
      ZIGGS_OPERATOR_KEY: 'test-key',
      ZIGGS_BACKEND_URL: `http://127.0.0.1:${server.address().port}`,
    },
  });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => { seen.output += d; check(); });
  const exited = once(child, 'exit');
  let timer;
  const inTime = await Promise.race([
    done.then(() => true),
    exited.then(() => false),
    new Promise((r) => (timer = setTimeout(() => r(false), 20_000))),
  ]);
  clearTimeout(timer);
  child.kill('SIGINT');
  const hardStop = setTimeout(() => child.kill('SIGKILL'), 15_000);
  const [code] = await exited;
  clearTimeout(hardStop);
  server.closeAllConnections();
  server.close();
  assert.ok(inTime, `the example never got there: ${JSON.stringify(seen, null, 1)}`);
  return { ...seen, code };
}

test('it completes a task with the word count, no model key needed, and stops on Ctrl+C', async () => {
  const run = await runExample([task('T1', 'Count the words: the quick brown fox')], {
    until: (seen) => seen.handled.includes('receipt-T1'),
  });
  assert.equal(run.saved.length, 1);
  assert.equal(run.saved[0].state, 'completed');
  assert.match(run.saved[0].result, /4 words/);
  assert.ok(run.saved[0].idempotencyKey, 'the save carries a key, so repeating it changes nothing');
  assert.equal(run.code, 0);
});

test('a task it cannot do ends as failed, never completed', async () => {
  const run = await runExample([task('T1', 'Write me a poem')], {
    until: (seen) => seen.handled.includes('receipt-T1'),
  });
  assert.deepEqual(run.saved.map((s) => s.state), ['failed']);
  assert.match(run.saved[0].result, /Count the words/);
});

test('a task assigned to someone else is left alone', async () => {
  const run = await runExample(
    [task('T1', 'Count the words: not yours', { assigneeId: 'agent-2' }), task('T2', 'Count the words: mine')],
    { until: (seen) => seen.handled.includes('receipt-T2') },
  );
  assert.deepEqual(run.saved.map((s) => s.taskId), ['T2']);
});

test('a task it has no access to is not worked and stays in the inbox', async () => {
  const run = await runExample(
    [task('T1', 'Count the words: secret'), task('T2', 'Count the words: mine')],
    { unreadable: ['T1'], until: (seen) => seen.handled.includes('receipt-T2') && seen.refused.includes('T1') },
  );
  assert.deepEqual(run.saved.map((s) => s.taskId), ['T2']);
  assert.ok(!run.handled.includes('receipt-T1'));
});

test('a result that could not be saved is not reported as done, and the task stays in the inbox', async () => {
  const run = await runExample([task('T1', 'Count the words: one two')], {
    saveStatus: 500,
    until: (seen) => /Could not save the result of T1/.test(seen.output),
  });
  assert.doesNotMatch(run.output, /T1 completed/);
  assert.ok(!run.handled.includes('receipt-T1'));
});
