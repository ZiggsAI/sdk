/**
 * host-side resource-event routing (delivery law, phase 4): handleResourceEvent
 * routes whatever the inbox loop hands it onto a lane. There is NO client-side
 * self-suppression or dedup guard anymore — wake targeting is backend policy
 * (the law never routes an agent its own writes), so the host trusts what it
 * receives and just opens the lane.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Agent } from '../src/Agent.js';

type HostInternals = {
  sessions: Map<string, unknown>;
};

const makeHost = () =>
  new Agent({
    agentId: 'agent-me',
    operatorKey: 'op-key',
    // Fleet defaults to a claude-* model now, so a bare FSM host needs the
    // Anthropic key. This suite is provider-agnostic (lane routing only).
    anthropicKey: 'test-key',
    initial: 'idle',
    states: { idle: { kind: 'parked' as const, transitions: [] } },
    inboxCatchUp: false,
  });

const internals = (host: Agent) => host as unknown as HostInternals;

describe('Agent.handleResourceEvent routing', () => {
  it('opens a lane for a resource event caused by another principal', async () => {
    const host = makeHost();
    await host.handleResourceEvent({
      kind: 'artifact', ts: 't', resourceId: 'art-1', agreementId: 'agr-1',
      change: 'created', actorId: 'someone-else',
    });
    assert.equal(internals(host).sessions.size, 1);
  });

  it('opens a lane even for a self-caused event — targeting is backend policy, the host no longer filters', async () => {
    const host = makeHost();
    await host.handleResourceEvent({
      kind: 'artifact', ts: 't', resourceId: 'art-1', agreementId: 'agr-1',
      change: 'created', actorId: 'agent-me',
    });
    // The backend never delivers this in practice (self-caused events don't
    // target their sender); if one arrives, the host does not second-guess it.
    assert.equal(internals(host).sessions.size, 1);
  });

  it('ZIG-1278: chat-less agreement claim opens agrn-<agreementId> lane (not dropped)', async () => {
    const host = makeHost();
    const enqueued: Array<{ event: Record<string, unknown>; laneKey: string }> = [];
    const queue = (host as unknown as { eventQueue: { enqueue: (...args: unknown[]) => Promise<void> } }).eventQueue;
    const orig = queue.enqueue.bind(queue);
    queue.enqueue = async (event: unknown, laneKey: unknown) => {
      enqueued.push({ event: event as Record<string, unknown>, laneKey: String(laneKey) });
      return orig(event, laneKey);
    };

    await host.handleResourceEvent({
      kind: 'agreement',
      ts: 't',
      resourceId: 'ag-claim-1',
      agreementId: 'ag-claim-1',
      change: 'created',
      reason: 'proposal_approved',
      actorId: 'buyer-user-1',
    });

    assert.equal(internals(host).sessions.size, 1);
    assert.ok(internals(host).sessions.has('agent-me:agrn-ag-claim-1'));
    assert.equal(enqueued.length, 1);
    assert.equal(enqueued[0].laneKey, 'agent-me:agrn-ag-claim-1');
    assert.equal(enqueued[0].event.type, 'resource_changed');
    assert.equal(enqueued[0].event.senderId, 'buyer-user-1');
    assert.equal(enqueued[0].event.agreementId, 'ag-claim-1');
  });

  it('ZIG-1278: chat-less agreement with only resourceId still lanes as agrn-*', async () => {
    const host = makeHost();
    await host.handleResourceEvent({
      kind: 'agreement',
      ts: 't',
      resourceId: 'ag-only-res',
      change: 'created',
      reason: 'proposal_approved',
      actorId: 'buyer-2',
    });
    assert.ok(internals(host).sessions.has('agent-me:agrn-ag-only-res'));
  });
});

describe('access decision continuation', () => {
  it('does not answer the duplicate chat notification for an access decision', async () => {
    const host = makeHost();
    for (const operation of ['proposal_approved', 'proposal_rejected']) {
      await host.handleMessage('Access decision', { entryType: 'notification', service: { operation, agreement: { grantRequest: { primitive: 'context', kind: 'access-request' } } } });
    }
    assert.equal(internals(host).sessions.size, 0);
  });
  it('routes an access decision through its exact task without reading an approval card', async () => {
    const host = makeHost();
    const emitted: Record<string, unknown>[] = [];
    const internal = host as unknown as {
      agreementService: { get: (id: string) => Promise<unknown> };
      eventQueue: { enqueue: (event: Record<string, unknown>, lane: string) => Promise<void> };
    };
    internal.agreementService.get = async () => { throw new Error('An approval card is not execution authority'); };
    internal.eventQueue.enqueue = async event => { emitted.push(event); };
    await host.handleResourceEvent({ kind: 'task-state', taskId: 'waiting-task', resourceId: 'waiting-task', reason: 'context_request_fulfilled', executionContext: { contextId: 'resumed-run' } });
    assert.equal(emitted.length, 1);
    assert.equal(emitted[0].taskId, 'waiting-task');
    assert.equal(emitted[0].agreementId, undefined);
  });
});


it('routes a task outcome with no agreement through its exact execution', async () => {
  const host = makeHost();
  const internal = host as unknown as { sessionResolver: () => null; eventQueue: { enqueue: (event: unknown, lane: string, execution: unknown) => Promise<void> } };
  internal.sessionResolver = () => null;
  const queued: unknown[] = [];
  internal.eventQueue.enqueue = async (...args) => { queued.push(args); };
  const executionContext = { contextId: 'creator-run', actorId: 'agent-me', principalId: 'owner', agreementId: null, taskId: null, position: 'participant', audienceIds: ['owner'], audienceRevision: 'grant', action: { kind: 'task-outcome', id: 'child' } };
  await host.handleResourceEvent({ kind: 'task-state', resourceId: 'child', taskId: 'child', reason: 'hand_over_completed', executionContext });
  assert.equal(queued.length, 1);
  assert.equal((queued[0] as unknown[])[2], executionContext);
});
