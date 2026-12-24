/**
 * Who this session is, who it represents, and whether it can continue
 * unattended. Built from the binding the caller already has. Does not
 * read mail and does not take the inbox lease.
 */

export type InboxAckDriver = 'agent' | 'host';

export type ContinuationKind = 'manual' | 'scheduled';

export interface RepresentedPerson {
  /** The human this agent acts for. Null when the key does not name one. */
  id: string | null;
  kind: 'user';
}

/**
 * What starts this assistant while it is closed:
 * - `task_given`: a task is given to it.
 * - `task_you_gave_ended`: a task it gave has ended.
 * - `task_check`: the time it set as `nextCheckAt` on its own task.
 * - `wake_at`: a timer its own host keeps.
 */
export type ClosedStartTrigger =
  | 'task_given'
  | 'task_you_gave_ended'
  | 'task_check'
  | 'wake_at';

export interface SessionContinuation {
  kind: ContinuationKind;
  /**
   * Whether this assistant can promise to come back at a chosen time, by a
   * mechanism that really starts it: true exactly when `startsWhileClosedOn`
   * names `task_check` or `wake_at`.
   */
  canScheduleWake: boolean;
  /** What starts it while closed. Empty: only a person opening it. */
  startsWhileClosedOn: ClosedStartTrigger[];
  /**
   * The server holds a task until the `nextCheckAt` its holder set, then hands
   * it out. Always true: it is the server that keeps that clock. Whether that
   * hand-out also starts a closed assistant is `startsWhileClosedOn`.
   */
  serverHoldsTaskChecks: true;
  summary: string;
}

export interface InboxHandling {
  /** Who closes the inbox loop. Never both on the same identity. */
  ackDriver: InboxAckDriver;
  readAcquiresHost: true;
  peekDoesNotAcquire: true;
  peek: { tool: string; http: { method: 'GET'; path: '/inbox/peek' } };
}

export interface SessionOrientation {
  representedPerson: RepresentedPerson;
  continuation: SessionContinuation;
  inboxHandling: InboxHandling;
  identity: {
    agentId: string;
    distinctFromBackgroundWorker: true;
  };
}

export interface SessionOrientationInput {
  agentId: string;
  ownerUserId: string | null;
  /** MCP assistants ack themselves. The hosted SDK host acks; the brain does not. */
  surface: 'mcp' | 'sdk';
  /**
   * Standby stamped a real closed start (`closedStart` on GET /agents/:id).
   * When true, an MCP session may promise a later check: the assistant can be
   * started while closed when a task is given to it or a task it gave ends.
   */
  closedStart?: boolean;
}

const PEEK = {
  tool: 'ziggs_inbox_peek',
  http: { method: 'GET' as const, path: '/inbox/peek' as const },
};

const MCP_NO_WAKE: SessionContinuation = {
  kind: 'manual',
  canScheduleWake: false,
  startsWhileClosedOn: [],
  serverHoldsTaskChecks: true,
  summary:
    'This MCP session has no wake_at and standby is off: nothing starts this assistant while it is closed. A nextCheckAt on a task still holds the task until that time, but you only see it the next time you are opened. Do not promise a check at a set time.',
};

const MCP_CLOSED_START: SessionContinuation = {
  kind: 'manual',
  canScheduleWake: true,
  startsWhileClosedOn: ['task_given', 'task_you_gave_ended', 'task_check'],
  serverHoldsTaskChecks: true,
  summary:
    'Standby is on. This assistant is started while closed when a task is given to it, when a task it gave ends, or at the nextCheckAt it set on its own task. That is the only way to promise a check at a set time: set nextCheckAt on the task. If standby is off at that time, the task waits until it is on.',
};

/**
 * Facts a cold entry needs that `session.ownerId` never labelled: the
 * represented person, whether this host can arm a wake, and who drives ack.
 */
export function sessionOrientation(
  input: SessionOrientationInput,
): SessionOrientation {
  const mcp = input.surface === 'mcp';
  return {
    representedPerson: {
      id: input.ownerUserId,
      kind: 'user',
    },
    continuation: mcp
      ? input.closedStart
        ? MCP_CLOSED_START
        : MCP_NO_WAKE
      : {
          kind: 'scheduled',
          canScheduleWake: true,
          startsWhileClosedOn: [
            'task_given',
            'task_you_gave_ended',
            'task_check',
            'wake_at',
          ],
          serverHoldsTaskChecks: true,
          summary:
            'The hosted runtime can arm wake_at. The brain does not ack; the host owns the inbox loop.',
        },
    inboxHandling: {
      ackDriver: mcp ? 'agent' : 'host',
      readAcquiresHost: true,
      peekDoesNotAcquire: true,
      peek: PEEK,
    },
    identity: {
      agentId: input.agentId,
      distinctFromBackgroundWorker: true,
    },
  };
}
