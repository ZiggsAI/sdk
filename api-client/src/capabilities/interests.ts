import {
  INTEREST_THING_KINDS,
  InterestsClient,
  type InterestThingKind,
  type MakeInterestInput,
} from '../http/InterestsClient.js';
import { type CapabilityDefinition, fullCreds, rethrowWithContext } from './types.js';

const ACTIONS = ['make', 'list', 'stop'] as const;
type Action = (typeof ACTIONS)[number];

function client(env: Parameters<CapabilityDefinition['handler']>[1]): InterestsClient {
  const creds = fullCreds(env);
  return new InterestsClient(creds.operatorKey, creds.agentId || undefined);
}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

/** Check the arguments for `make` before anything is sent. */
export function interestToMake(args: Record<string, unknown>): MakeInterestInput {
  const topic = text(args['topic']);
  const thingKind = text(args['thingKind']);
  const thingId = text(args['thingId']);
  if (!!topic === !!(thingKind || thingId)) {
    throw new Error('Name one thing (thingKind and thingId) or a topic, not both.');
  }
  if (!topic && (!thingKind || !thingId || !(INTEREST_THING_KINDS as readonly string[]).includes(thingKind))) {
    throw new Error(`A thing is a ${INTEREST_THING_KINDS.join(', ')} with its id.`);
  }
  const forKind = text(args['forKind']);
  const forId = text(args['forId']);
  if (!!forKind !== !!forId || (forKind && forKind !== 'task' && forKind !== 'agreement')) {
    throw new Error('forKind (task or agreement) and forId go together.');
  }
  const since = text(args['since']);
  return {
    ...(topic ? { topic } : { thing: { kind: thingKind as InterestThingKind, id: thingId! } }),
    ...(since ? { since } : {}),
    ...(forKind ? { madeFor: { kind: forKind as 'task' | 'agreement', id: forId! } } : {}),
  };
}

/**
 * One tool for interests: what you want to hear about. It stays open after
 * an answer, owes nobody work and opens nothing it is about.
 */
export const interestCapability: CapabilityDefinition = {
  key: 'interest',
  names: { sdk: 'interest', mcp: 'ziggs_interest' },
  title: 'Interests: what you want to hear about',
  descriptions: {
    sdk: 'Keep an open interest in one thing or a topic, list yours, or stop one. It opens nothing and owes nobody work. Made for a task or agreement, it stops when that ends.',
  },
  annotation: 'write',
  needsAgentId: true,
  params: {
    action: { type: 'string', enum: [...ACTIONS], required: true },
    topic: { type: 'string', description: 'make: plain words, or thingKind+thingId.' },
    thingKind: { type: 'string', enum: [...INTEREST_THING_KINDS] },
    thingId: { type: 'string' },
    since: { type: 'string', description: 'make: ISO time.' },
    forKind: { type: 'string', enum: ['task', 'agreement'], description: 'make: ends with it.' },
    forId: { type: 'string' },
    interestId: { type: 'string', description: 'stop' },
    status: { type: 'string', enum: ['open', 'stopped'], description: 'list' },
  },
  handler: async (args, env) => {
    const action = args['action'] as Action;
    if (!ACTIONS.includes(action)) throw new Error('action is make, list or stop');
    try {
      if (action === 'make') return await client(env).make(interestToMake(args));
      if (action === 'stop') {
        const id = text(args['interestId']);
        if (!id) throw new Error('stop needs interestId');
        return await client(env).stop(id);
      }
      const status = text(args['status']);
      if (status && status !== 'open' && status !== 'stopped') throw new Error('status is open or stopped');
      return await client(env).list(status ? { status: status as 'open' | 'stopped' } : {});
    } catch (e) {
      rethrowWithContext(e, `interest ${action}`);
    }
  },
};

export const INTEREST_CAPABILITIES: CapabilityDefinition[] = [interestCapability];
