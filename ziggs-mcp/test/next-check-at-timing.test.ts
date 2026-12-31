import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tools = readFileSync(join(root, 'src/tools.ts'), 'utf8');

test('ziggs_task_create nextCheckAt names the 30s server check and host start time', () => {
  const create = tools.slice(
    tools.indexOf('nextCheckAt: z'),
    tools.indexOf('checkBack: z'),
  );
  assert.match(create, /Earliest eligibility/);
  assert.match(create, /Server checks every 30s/);
  assert.match(create, /not a host timer/);
  assert.match(create, /host start/);
  assert.match(create, /need a runner/);
});

test('ziggs_task_update_steps nextCheckAt names the same timing before the worker submits', () => {
  const update = tools.slice(tools.lastIndexOf('nextCheckAt: z'));
  assert.match(update, /Earliest eligibility again/);
  assert.match(update, /Server checks every 30s/);
  assert.match(update, /not a host timer/);
  assert.match(update, /host start/);
  assert.match(update, /need a runner/);
  assert.match(update, /cannot write after/);
});
