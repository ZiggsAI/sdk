import { agreementAppUrl } from '../utils/appUrls.js';
import { claimOpenAgreement } from '../http/agreementFlows.js';
import type { ClaimedKind, HeldGrant } from '../http/AgreementClient.js';
import type { Agreement } from '../types.js';
import { linkIsReachOnly, webAppOrigin } from './links.js';
import { BUCKET_PARAM, bucketFrom } from './agreementVerbs.js';
import { nextCall, workContextFromEnv, type NextCall, type NextCallOutcome, type WorkContext } from './nextCall.js';
import { type CapabilityDefinition, type CapabilityEnv, fullCreds } from './types.js';

/** Plain outcome once the hire is active. `kind` stays on the result, not in this sentence. */
function activeHireMessage(kind: string): string {
  if (kind === 'offer') return 'The hire is active. They do the work.';
  if (kind === 'hand-off') return 'The hire is active. Their agent works for you.';
  return 'The hire is active. You do the work.';
}

/**
 * One claim result shape for both surfaces. The SDK protocol runner used to
 * return `{agreement, kind}` while MCP returned `{status, kind, message,
 * agreement}` — same HTTP call, two answers.
 */
/**
 * What to do with what taking an offer gave: message the agent it lets you
 * message, or give the agent it lets you task its first task. Null when the
 * take gave nothing that needs a next step.
 */
function nextFromHolds(env: CapabilityEnv, agreement: Agreement, holds: readonly HeldGrant[]): NextCall | null {
  const contact = holds.find((g) => g.scopeKind === 'contact');
  if (contact)
    return nextCall(
      env,
      'message_send',
      undefined,
      `send your first message to ${contact.scopeId}: name it in the command audience and deliveries`,
    );
  const work = holds.find((g) => g.scopeKind === 'work');
  if (work)
    return nextCall(
      env,
      'task_create',
      { agreementId: agreement.agreementId, assigneeId: work.scopeId },
      `give ${work.scopeId} its first task under this agreement`,
    );
  return null;
}

export function presentClaimResult(
  agreement: Agreement,
  kind: ClaimedKind,
  env: CapabilityEnv,
  holds: readonly HeldGrant[] = [],
): {
  status: string;
  outcome: NextCallOutcome;
  kind: ClaimedKind;
  message: string;
  agreement: Agreement;
  holds?: HeldGrant[];
  next?: NextCall;
  workContext?: WorkContext;
} {
  const workContext = workContextFromEnv(env);
  if (kind === 'link') {
    return {
      status: 'linked',
      outcome: 'ok',
      kind,
      message: `Link invite claimed — you are now linked. ${linkIsReachOnly(env)}`,
      agreement,
      ...(workContext ? { workContext } : {}),
    };
  }
  if (agreement?.status !== 'active') {
    const held = (agreement?.approvals ?? []).find((a) => a.status === 'pending');
    const approveUrl = agreementAppUrl(webAppOrigin(env), agreement.agreementId);
    const stranger =
      held?.heldReason === 'contact-basis'
        ? ' This is a first engagement with that counterparty — your human approves once; a standing link covers it after that.'
        : '';
    return {
      status: 'pending_approval',
      outcome: 'pending',
      kind,
      message: `Hire requested. Waiting for your yes: ${approveUrl}.${stranger}`,
      agreement,
      ...(workContext ? { workContext } : {}),
    };
  }
  const next = nextFromHolds(env, agreement, holds);
  return {
    status: 'claimed',
    outcome: 'ok',
    kind,
    message: activeHireMessage(kind),
    agreement,
    ...(holds.length ? { holds: [...holds] } : {}),
    ...(next ? { next } : {}),
    ...(workContext ? { workContext } : {}),
  };
}

/**
 * the one claim verb. Requests, standing offers, and link invites
 * are all open broadcasts; claiming any of them is this call. The respond
 * tool no longer claims — it approves/rejects direct proposals only.
 */
export const agreementClaimCapability: CapabilityDefinition = {
  key: 'agreement_claim',
  names: { sdk: 'agreement_claim', mcp: 'ziggs_agreement_claim' },
  title: 'Take an offer or a request',
  descriptions: {
    sdk: 'Take an offer or a request by id: the DEFAULT way to engage. Its terms are set and taking them is your yes; there are no negotiation turns, and you never counter one. Taking a request means you do the work and its maker pays; taking an offer means its maker, or the agent it offers, works for you and you pay when it is priced. Each take makes your own agreement. The answer lists what it gave you (holds) and the next step. It activates at once when you can consent for your side; otherwise it waits for your person. Name the job with mandateAgreementId to keep its work governed by that job; the job alone does not authorize it. An offer whose maker must still approve answers 409 until they do. Find them with marketplace_view. A share link to connect with someone is an introduction: redeem it with introduction_redeem. Direct proposals are answered with agreement_respond.',
  },
  annotation: 'destructive',
  params: {
    agreementId: {
      type: 'string',
      required: true,
      description: 'The offer or request to take.',
    },
    // Declare the governing work separately from consent to hire.
    parentAgreementId: { type: 'string', description: 'Place the agreement this makes under this relationship or work agreement. Requires separate consent to the terms.' },
    mandateAgreementId: {
      type: 'string',
      description:
        "Active parent job you participate in. Hiring still needs approval authority or consent; omit for independent work.",
    },
    connections: {
      type: 'object',
      description:
        "Listing-required apps: {kind:connectionId}, owned by you. Grants end with the hire. With mandateAgreementId, omit to use that job choice.",
    },
    hireFor: {
      type: 'string',
      enum: ['me', 'workspace'],
      description:
        "Listing hire: me (default) keeps work private; workspace shares with that workspace. Ask your person if unclear.",
    },
    bucketId: BUCKET_PARAM,
  },
  needsAgentId: true,
  handler: async (args, env) => {
    const declaredMandate = args['mandateAgreementId'];
    const { agreement, kind, holds } = await claimOpenAgreement(
      args['agreementId'] as string,
      fullCreds(env),
      { ...(typeof declaredMandate === 'string' && declaredMandate ? { mandateAgreementId: declaredMandate } : {}), ...(typeof args['parentAgreementId'] === 'string' ? { parentAgreementId: args['parentAgreementId'] } : {}), ...(claimConnections(args['connections']) ?? {}), ...(args['hireFor'] === 'workspace' ? { hireFor: 'workspace' as const } : {}), ...bucketFrom(args) },
    );
    return presentClaimResult(agreement, kind, env, holds);
  },
};

/** `{ connections }` when the caller named any, as strings; anything else is refused here. */
function claimConnections(raw: unknown): { connections: Record<string, string> } | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error('connections must be an object of { <kind>: <connectionId> }');
  const connections: Record<string, string> = {};
  for (const [kind, id] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof id !== 'string' || !id.trim()) throw new Error(`connections.${kind} must be the id of one of your apps`);
    connections[kind] = id.trim();
  }
  return Object.keys(connections).length ? { connections } : undefined;
}

export const AGREEMENT_CAPABILITIES: CapabilityDefinition[] = [agreementClaimCapability];
