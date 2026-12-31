import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  taskCreateTool,
  taskUpdatePlanStepTool,
} from '../src/platform/tools/tier1/protocolTools.js';

function paramDescription(tool: {
  schema: { function: { parameters: { properties: Record<string, { description?: string }> } } };
}, name: string): string {
  const param = tool.schema.function.parameters.properties[name];
  assert.ok(param?.description, `${name} missing`);
  return param.description;
}

test('hosted task_create nextCheckAt matches the MCP timing copy', () => {
  const d = paramDescription(taskCreateTool, 'nextCheckAt');
  assert.match(d, /Earliest eligibility/);
  assert.match(d, /Server checks every 30s/);
  assert.match(d, /not a host timer/);
  assert.match(d, /need a runner/);
});

test('hosted task_update_plan_step nextCheckAt matches the MCP timing copy', () => {
  const d = paramDescription(taskUpdatePlanStepTool, 'nextCheckAt');
  assert.match(d, /Earliest eligibility again/);
  assert.match(d, /Server checks every 30s/);
  assert.match(d, /not a host timer/);
  assert.match(d, /need a runner/);
  assert.match(d, /cannot write after/);
});
