import assert from 'node:assert/strict';
import { it } from 'node:test';
import { buildReadPlan } from '../src/inboxToolResult.js';
import { buildDecidedForMeItems } from '../src/pendingDecisions.js';

it('names the task pointer for creator approval and completion without an approval agreement', () => {
  for (const reason of ['hand_over_approved', 'hand_over_completed']) {
    const inbox = { deliveries: [{ kind: 'task-state', resourceId: 'created-task', taskId: 'created-task', receiptId: reason, eventId: reason, assigneeId: 'creator', action: { kind: 'task-outcome', id: 'created-task' }, actionState: 'ready', reason, ts: '2026-12-01T00:00:00Z' }], tasksAwaitingMe: [], proposalsAwaitingMe: [], connectionRequestsAwaitingMe: [] } as never;
    const items = buildDecidedForMeItems(inbox);
    assert.equal(items.length, 1);
    assert.equal(items[0].next[0].args.ref, 'created-task');
    assert.doesNotMatch(items[0].sentence, /agreement/);
    assert.ok(buildReadPlan(inbox, undefined, { agentId: 'creator' }).plan.some(call => call.args.ref === 'created-task'));
  }
});
