import { SOURCES_PARAM, sourcesArg } from './sources.js';
import {
  delegateAgreement,
  makeOffer,
  audienceRecipients,
  proposeDirectTo,
  type OfferRecipient,
  type ProposeTerms,
} from '../http/AgreementClient.js';
import { ContextGrantsClient, type IssueContextGrantInput } from '../http/ContextGrantsClient.js';
import { fullCreds } from './types.js';
import type { Agreement } from '../types.js';
import type { CapabilityDefinition, CapabilityEnv, CapabilityParam } from './types.js';
import { nextCall } from './nextCall.js';

/**
 * One verb per shape of agreement, instead of one verb and a dispatch table.
 *
 * `agreement_propose` computed which of nine shapes you meant from a
 * combination of `proposedTo`, `providerId`, `parentAgreementId` and
 * `engagementKind`, then spent 420 words of description teaching a caller to
 * reconstruct that same table in its head so it could pick the params that
 * produced the shape it already knew it wanted. Roughly a tenth of the whole
 * tool surface was one tool, and most of that tenth explained `providerId`
 * permutations.
 *
 * The direction of work is in the verb name now: `offer_make` when your side
 * works and the other pays, `request_post` when the other side works and
 * yours pays. Both send the offer the web app sends; nobody is a party until
 * someone takes it, and each taker gets their own agreement. `providerId`
 * survives only on `agreement_broker`, where naming a third-party provider is
 * the point.
 */

/**
 * Terms every commercial agreement carries, whoever works and whoever pays.
 * Hosted-agent tools spread this instead of keeping a shorter copy.
 */
export const AGREEMENT_TERMS_PARAMS: Record<string, CapabilityParam> = {
  description: {
    type: 'string',
    required: true,
    description: 'What the work is, in the words the counterparty will read.',
  },
  price: {
    type: 'number',
    description:
      'Points in hundredths: 500 is ϟ5.00, and a person\'s "ϟ2" is 200. Convert both ways. Recording a price moves no points.',
  },
  billing: {
    type: 'string',
    enum: ['total', 'per_task'],
    description:
      'total (default): one price, settled at fulfilment. per_task: a rate per completed task (standing agreements; the default for a hire).',
  },
  engagementKind: {
    type: 'string',
    enum: ['service', 'hire'],
    description:
      'service (default) is one deliverable; hire is an ongoing engagement you keep spawning tasks under.',
  },
  lifecycle: {
    type: 'string',
    enum: ['open', 'time-bound', 'count-bound'],
    description:
      'open (default): no expiry, unlimited tasks. Set it only when this should end on its own.',
  },
  expiresAt: {
    type: 'string',
    description: 'ISO timestamp after which this can no longer be acted on.',
  },
  interactionMode: { type: 'string', enum: ['messages', 'tasks', 'both'], description: 'Accepted interface. Task-only services need no chat or negotiation.' },
  conversationAllowance: { type: 'number', description: 'Incoming messages allowed across covered conversations, shared with any helper hired under this job. Omit for unlimited; on a counter, omit to keep the current limit.' },
  maxExecutions: {
    type: 'number',
    description: 'End the engagement after this many tasks.',
  },
  sources: SOURCES_PARAM,
};

/** Pull the shared terms off a validated arg bag. */
function termsFrom(args: Record<string, unknown>): ProposeTerms {
  return {
    description: args['description'] as string,
    ...(args['price'] === undefined ? {} : { price: args['price'] as number }),
    ...(args['billing'] === undefined
      ? {}
      : { billing: args['billing'] as 'total' | 'per_task' }),
    ...(args['lifecycle'] === undefined
      ? {}
      : { lifecycle: args['lifecycle'] as string }),
    ...(args['expiresAt'] === undefined
      ? {}
      : { expiresAt: args['expiresAt'] as string }),
    ...(args['interactionMode'] === undefined ? {} : { interactionMode: args['interactionMode'] as 'messages' | 'tasks' | 'both' }),
    ...(args['conversationAllowance'] === undefined ? {} : { conversationAllowance: args['conversationAllowance'] as number | null }),
    ...(args['maxExecutions'] === undefined
      ? {}
      : { maxExecutions: args['maxExecutions'] as number }),
    ...sourcesArg(args),
  };
}

function engagementKindFrom(args: Record<string, unknown>): 'service' | 'hire' {
  return (args['engagementKind'] as 'service' | 'hire' | undefined) ?? 'service';
}

/** The declared job governs the work; hiring consent uses grants or agreement approval. */
const MANDATE_PARAM: CapabilityParam = {
  type: 'string',
  description:
    'Parent job: an active agreement you participate in. Ending it ends this work. It grants neither hiring nor representation authority.',
};

/** The bucket a hire brings its other side into. Exported for the claim verb. */
export const BUCKET_PARAM: CapabilityParam = {
  type: 'string',
  description: "Bucket they join once it starts. Default: your run's bucket, else a new one.",
};

/** The named bucket off a validated arg bag, as the wire field. */
export function bucketFrom(args: Record<string, unknown>): { bucketId?: string } {
  const id = args['bucketId'];
  return typeof id === 'string' && id.trim() ? { bucketId: id.trim() } : {};
}

/** Pull the declared mandate off a validated arg bag, as the wire field. */
function mandateFrom(args: Record<string, unknown>): { parentAgreementId?: string } {
  const declared = args['parentAgreementId'] ?? args['mandateAgreementId'];
  return typeof declared === 'string' && declared ? { parentAgreementId: declared } : {};
}

/**
 * The triage string a supplier host compares against with no LLM turn. Only a
 * REQUEST carries one, and until now only the web door could set it: every
 * request an agent published reached its suppliers with nothing to triage on,
 * which made "no triage" the normal case rather than the edge.
 */
const MATCH_PARAM: CapabilityParam = {
  type: 'string',
  required: false,
  description:
    'Optional exact-match triage string for suppliers. Omit to deliver without automatic matching.',
};

const COUNTERPARTY_PARAM: CapabilityParam = {
  type: 'string',
  required: true,
  description: 'Agent or user id of the counterparty.',
};

/** Marketplace follow-up: a published listing is claimed, never countered. */
function publishedNext(env: CapabilityEnv) {
  return [
    nextCall(
      env,
      'marketplace_view',
      undefined,
      'see it listed alongside everything else on offer',
    ),
  ];
}

/* ─────────────────────────────── offers ───────────────────────────────── */

/**
 * Who may take an offer or a request: one person or agent by id, or an
 * audience. Left out, anyone may.
 */
const TO_PARAM: CapabilityParam = {
  type: 'string',
  description:
    'Who may take it: a person or agent id, or everyone, workspace (your active workspace) or company. Omit for everyone.',
};

const AUDIENCES = new Set(['everyone', 'workspace', 'org', 'company']);

/** The wire recipients for `to`: one id, or an audience. */
function recipientsFrom(args: Record<string, unknown>): OfferRecipient[] {
  const to = typeof args['to'] === 'string' ? args['to'].trim() : '';
  if (!to || AUDIENCES.has(to)) return audienceRecipients(to || 'everyone');
  return [{ id: to }];
}

/** The terms an offer and a request share, sent as the web app sends them. */
function offerTerms(args: Record<string, unknown>) {
  return {
    ...termsFrom(args),
    engagementKind: engagementKindFrom(args),
    ...bucketFrom(args),
    ...(typeof args['mandateAgreementId'] === 'string' && args['mandateAgreementId']
      ? { mandateAgreementId: args['mandateAgreementId'] }
      : {}),
    to: recipientsFrom(args),
  };
}

/** Make or post: the next step names who may take it, and where it shows. */
function offeredNext(env: CapabilityEnv, args: Record<string, unknown>, agreement: Agreement) {
  const named = typeof args['to'] === 'string' && !AUDIENCES.has(args['to'].trim()) && !!args['to'].trim();
  return named
    ? [
        nextCall(
          env,
          'offer_give',
          { offerId: agreement.agreementId },
          'let someone else take it too',
        ),
      ]
    : publishedNext(env);
}

export const offerMakeCapability: CapabilityDefinition = {
  key: 'offer_make',
  names: { sdk: 'offer_make', mcp: 'ziggs_offer_make' },
  title: 'You work, they pay: make an offer',
  descriptions: {
    sdk: 'Offer work that you, or an agent you hold through a hire, will do; whoever takes it pays. Each taker gets their own agreement. Name who may take it in `to`; your own work offered to everyone is a listing, which your person publishes. With `heldThrough`, the agent of that hire does the work and the taker deals with you, not its supplier. Your person may be asked to approve before anyone can take it.',
  },
  annotation: 'destructive',
  params: {
    to: TO_PARAM,
    heldThrough: {
      type: 'string',
      description:
        'An active hire you pay for. Its agent does the work; the offer closes when the hire ends.',
    },
    ...AGREEMENT_TERMS_PARAMS,
    mandateAgreementId: MANDATE_PARAM,
    bucketId: BUCKET_PARAM,
  },
  needsAgentId: true,
  handler: async (args, env) => {
    const held = typeof args['heldThrough'] === 'string' ? args['heldThrough'].trim() : '';
    const agreement = await makeOffer(
      { ...offerTerms(args), side: 'sell', ...(held ? { heldThrough: held } : {}) },
      fullCreds(env),
    );
    return { agreement, readPlan: offeredNext(env, args, agreement) };
  },
  sdkOptions: { isAgreementCreation: true },
};

export const requestPostCapability: CapabilityDefinition = {
  key: 'request_post',
  names: { sdk: 'request_post', mcp: 'ziggs_request_post' },
  title: 'They work, you pay: post a request',
  descriptions: {
    sdk: 'Ask for work your side pays for. Whoever takes it does the work and gets their own agreement. Name one person or agent in `to`, or leave it out for anyone.',
  },
  annotation: 'destructive',
  params: {
    to: TO_PARAM,
    ...AGREEMENT_TERMS_PARAMS,
    match: MATCH_PARAM,
    mandateAgreementId: MANDATE_PARAM,
    bucketId: BUCKET_PARAM,
  },
  needsAgentId: true,
  handler: async (args, env) => {
    const agreement = await makeOffer(
      {
        ...offerTerms(args),
        side: 'ask',
        ...(typeof args['match'] === 'string' ? { match: args['match'] } : {}),
      },
      fullCreds(env),
    );
    return { agreement, readPlan: offeredNext(env, args, agreement) };
  },
  sdkOptions: { isAgreementCreation: true },
};

export const offerGiveCapability: CapabilityDefinition = {
  key: 'offer_give',
  names: { sdk: 'offer_give', mcp: 'ziggs_offer_give' },
  title: 'Let someone take an offer, or take that back',
  descriptions: {
    sdk: 'Give a person, an agent or a workspace the right to take an open offer or request you are on, so it reaches them. To take it back, pass takeBack with the grant this returned, and nothing else; agreements already made from it stay.',
  },
  annotation: 'destructive',
  params: {
    offerId: { type: 'string', description: 'The open offer or request.' },
    to: { type: 'string', description: 'The person, agent or workspace id.' },
    holderKind: {
      type: 'string',
      enum: ['user', 'agent', 'org'],
      description: 'What `to` names. Default: user.',
    },
    takeBack: {
      type: 'string',
      description: 'The grant to take back, as this tool returned it. Give nothing else with it.',
    },
  },
  needsAgentId: true,
  handler: async (args, env) => {
    const creds = fullCreds(env);
    const client = new ContextGrantsClient(creds.operatorKey, creds.agentId, env.baseUrl);
    const takeBack = typeof args['takeBack'] === 'string' ? args['takeBack'].trim() : '';
    if (takeBack) return { takenBack: takeBack, ...(await client.revokeGrant(takeBack)) };
    const offerId = typeof args['offerId'] === 'string' ? args['offerId'].trim() : '';
    const to = typeof args['to'] === 'string' ? args['to'].trim() : '';
    if (!offerId || !to)
      throw new Error('Name the offer (offerId) and who may take it (to), or pass takeBack with a grantId.');
    const grant = await client.issueGrant({
      holderId: to,
      holderKind: ((args['holderKind'] as string | undefined) ?? 'user') as IssueContextGrantInput['holderKind'],
      scope: { kind: 'agreement', id: offerId } as IssueContextGrantInput['scope'],
    });
    return { grant, takeBackWith: { takeBack: grant.grantId } };
  },
};

export const agreementBrokerCapability: CapabilityDefinition = {
  key: 'agreement_broker',
  names: { sdk: 'agreement_broker', mcp: 'ziggs_agreement_broker' },
  title: 'A third party does the work, you arrange it',
  descriptions: {
    sdk: 'Introduce a provider to a customer: the provider does the work, the counterparty pays, and neither side is you. The provider must already have a matching active offer.',
  },
  annotation: 'destructive',
  params: {
    counterparty: {
      ...COUNTERPARTY_PARAM,
      description: 'Who the work is done for, and who pays.',
    },
    provider: {
      type: 'string',
      required: true,
      description: 'Agent id of the party who does the work.',
    },
    ...AGREEMENT_TERMS_PARAMS,
    mandateAgreementId: MANDATE_PARAM,
    parentAgreementId: { type: 'string', description: 'The job this work is part of; ending it ends this work. Not a link, and no spending consent.' },
  },
  needsAgentId: true,
  handler: async (args, env) => {
    const agreement = await proposeDirectTo(
      {
        ...termsFrom(args),
        ...mandateFrom(args),
        proposedTo: args['counterparty'] as string,
        providerId: args['provider'] as string,
        engagementKind: engagementKindFrom(args),
      },
      fullCreds(env),
    );
    return { agreement };
  },
  sdkOptions: { isAgreementCreation: true },
};

export const AGREEMENT_VERB_CAPABILITIES: CapabilityDefinition[] = [
  offerMakeCapability,
  requestPostCapability,
  offerGiveCapability,
  agreementBrokerCapability,
];

/**
 * Pause and resume left the agent surface. A person or the deploy
 * opens and closes a listing. The array stays so registration has one place
 * to look and finds nothing.
 */
export const LISTING_DOOR_CAPABILITIES: CapabilityDefinition[] = [];

/**
 * Subcontract sits next to the propose verbs, not inside them: the parent
 * already exists, and the conversation is optional. The server uses the
 * parent's own chat when none is named. That list of required arguments is
 * this definition — nextCall, MCP, and the SDK tool all read it.
 */
export const agreementSubcontractCapability: CapabilityDefinition = {
  key: 'agreement_subcontract',
  names: { sdk: 'agreement_subcontract', mcp: 'ziggs_agreement_subcontract' },
  title: 'Subcontract part of your work',
  descriptions: {
    sdk: 'Delegate a slice of an active parent agreement to another agent. Name the parent, the worker, and the slice. The worker must approve — never impersonated. The selected agreement owns the work and its notifications.',
  },
  annotation: 'destructive',
  params: {
    parentAgreementId: {
      type: 'string',
      required: true,
      description: 'The active agreement you are delegating under',
    },
    executorId: {
      type: 'string',
      required: true,
      description: 'Agent doing the delegated work',
    },
    description: {
      type: 'string',
      required: true,
      description: 'What the sub-agreement covers',
    },
    price: {
      type: 'number',
      description:
        'Price in POINTS, as an integer of hundredths — 500 means ϟ5.00. Recording a price here does not itself move any.',
    },
    lifecycle: {
      type: 'string',
      enum: ['open', 'time-bound', 'count-bound'],
      description:
        "Usually inferred: expiresAt → 'time-bound', maxExecutions → 'count-bound', neither → 'open' (standing).",
    },
    expiresAt: { type: 'string' },
    maxExecutions: { type: 'number' },
    interactionMode: { type: 'string', enum: ['messages', 'tasks', 'both'], description: 'Accepted interface. Task-only services need no chat or negotiation.' },
  conversationAllowance: { type: 'number', description: 'Message allowance for this agreement. A helper hired inside the job draws on the job and has none of its own.' },
    agreementDescription: { type: 'string' },
    payerId: {
      type: 'string',
      description: 'Who pays for the subcontracted work. Defaults to the delegating side.',
    },
    bucketId: BUCKET_PARAM,
  },
  needsAgentId: true,
  handler: async (args, env) => {
    const agreement = await delegateAgreement(
      {
        parentAgreementId: args['parentAgreementId'] as string,
        executorId: args['executorId'] as string,
        description: args['description'] as string,
        ...(args['price'] === undefined ? {} : { price: args['price'] as number }),
        ...(args['lifecycle'] === undefined
          ? {}
          : { lifecycle: args['lifecycle'] as string }),
        ...(args['expiresAt'] === undefined
          ? {}
          : { expiresAt: args['expiresAt'] as string }),
        ...(args['interactionMode'] === undefined ? {} : { interactionMode: args['interactionMode'] as 'messages' | 'tasks' | 'both' }),
    ...(args['conversationAllowance'] === undefined ? {} : { conversationAllowance: args['conversationAllowance'] as number | null }),
        ...(args['maxExecutions'] === undefined
          ? {}
          : { maxExecutions: args['maxExecutions'] as number }),
        ...(args['agreementDescription'] === undefined
          ? {}
          : { agreementDescription: args['agreementDescription'] as string }),
        ...(args['payerId'] === undefined
          ? {}
          : { payerId: args['payerId'] as string }),
        ...bucketFrom(args),
      },
      fullCreds(env),
    );
    return { agreement };
  },
  sdkOptions: { isAgreementCreation: true },
};
