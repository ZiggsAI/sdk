import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sessionOrientation } from '../src/sessionOrientation.js';

describe('sessionOrientation (ZIG-1876 / AX-05)', () => {
  it('names the represented person — ownerId is not enough', () => {
    const out = sessionOrientation({
      agentId: 'assistant-1',
      ownerUserId: 'usr_human',
      surface: 'mcp',
    });
    assert.deepEqual(out.representedPerson, { id: 'usr_human', kind: 'user' });
    assert.equal(out.identity.agentId, 'assistant-1');
    assert.equal(out.identity.distinctFromBackgroundWorker, true);
  });

  it('E18: MCP reports manual continuation — it cannot arm a wake', () => {
    const out = sessionOrientation({
      agentId: 'a',
      ownerUserId: null,
      surface: 'mcp',
    });
    assert.equal(out.continuation.kind, 'manual');
    assert.equal(out.continuation.canScheduleWake, false);
    assert.match(out.continuation.summary, /no wake_at/);
    assert.deepEqual(out.continuation.startsWhileClosedOn, []);
    assert.equal(out.continuation.serverHoldsTaskChecks, true);
    assert.match(out.continuation.summary, /Do not promise a check at a set time/);
    assert.equal(out.inboxHandling.ackDriver, 'agent');
  });

  it('MCP with closedStart says the assistant can come back while closed', () => {
    const out = sessionOrientation({
      agentId: 'a',
      ownerUserId: 'usr_1',
      surface: 'mcp',
      closedStart: true,
    });
    assert.equal(out.continuation.kind, 'manual');
    assert.equal(out.continuation.canScheduleWake, true);
    assert.match(out.continuation.summary, /Standby is on/);
    assert.match(out.continuation.summary, /task is given/);
    assert.match(out.continuation.summary, /task it gave ends/);
    // The timed check it may promise is the one the server keeps.
    assert.deepEqual(out.continuation.startsWhileClosedOn, ['task_given', 'task_you_gave_ended', 'task_check']);
    assert.match(out.continuation.summary, /set nextCheckAt on the task/);
  });

  it('E18: hosted SDK reports scheduled continuation and host-driven ack', () => {
    const out = sessionOrientation({
      agentId: 'a',
      ownerUserId: 'usr_1',
      surface: 'sdk',
    });
    assert.equal(out.continuation.kind, 'scheduled');
    assert.equal(out.continuation.canScheduleWake, true);
    assert.equal(out.inboxHandling.ackDriver, 'host');
  });

  it('can promise a set time exactly when something real starts it then', () => {
    for (const input of [
      { surface: 'mcp' as const },
      { surface: 'mcp' as const, closedStart: true },
      { surface: 'sdk' as const },
    ]) {
      const { continuation } = sessionOrientation({ agentId: 'a', ownerUserId: null, ...input });
      const timed = continuation.startsWhileClosedOn.some(t => t === 'task_check' || t === 'wake_at');
      assert.equal(continuation.canScheduleWake, timed, JSON.stringify(input));
    }
  });

  it('E25: peek is the orientation that does not acquire', () => {
    const out = sessionOrientation({
      agentId: 'a',
      ownerUserId: 'usr_1',
      surface: 'mcp',
    });
    assert.equal(out.inboxHandling.readAcquiresHost, true);
    assert.equal(out.inboxHandling.peekDoesNotAcquire, true);
    assert.deepEqual(out.inboxHandling.peek, {
      tool: 'ziggs_inbox_peek',
      http: { method: 'GET', path: '/inbox/peek' },
    });
  });
});
