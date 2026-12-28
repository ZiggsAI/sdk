/**
 * What this process does when the model provider refuses its key.
 *
 * A spent usage limit, an unpaid balance or a revoked key refuses every call
 * made with that key until a person changes something, so trying again a moment
 * later only makes noise. The first refusal holds the key for every agent in
 * the process that uses it. When the hold is up, one call goes through as a
 * trial: an answer ends the hold, another refusal makes the next one longer.
 *
 * A rate limit or an overloaded provider is not a refusal of the key: those
 * pass by themselves and are left to the normal retry.
 */
export type ModelRefusalReason = 'usage_limit' | 'billing' | 'key_rejected';

export interface ModelKeyHold {
  reason: ModelRefusalReason;
  /** When the key was first refused. */
  since: number;
  /** When a call may be tried again. */
  retryAt: number;
}

export const MODEL_HOLD_BASE_MS = 5 * 60_000;
export const MODEL_HOLD_MAX_MS = 30 * 60_000;
/** How long the others wait for a trial that has neither answered nor failed. */
const TRIAL_MS = 5 * 60_000;

/** The model was not called, or refused: the key is held until `retryAt`. */
export class ModelKeyHeld extends Error {
  readonly code = 'MODEL_KEY_HELD';
  readonly reason: ModelRefusalReason;
  readonly retryAt: number;
  /** This refusal is the one that started the hold. */
  readonly first: boolean;
  constructor(hold: ModelKeyHold, first = false) {
    super(`The model provider refuses this key (${hold.reason}); next try at ${new Date(hold.retryAt).toISOString()}`);
    this.name = 'ModelKeyHeld';
    this.reason = hold.reason;
    this.retryAt = hold.retryAt;
    this.first = first;
  }
}

export function isModelKeyHeld(err: unknown): err is ModelKeyHeld {
  return (err as { code?: unknown } | null)?.code === 'MODEL_KEY_HELD';
}

/** Why the provider refused the key, or null when the failure is something else. */
export function modelRefusalReason(err: unknown): ModelRefusalReason | null {
  const message = typeof err === 'string' ? err : (err as { message?: unknown } | null)?.message;
  if (typeof message !== 'string') return null;
  if (/reached your specified (api|workspace) usage limits/i.test(message)) return 'usage_limit';
  if (/credit balance is too low|billing_error|account_on_hold/i.test(message)) return 'billing';
  if (/invalid x-api-key|invalid api key|authentication_error/i.test(message)) return 'key_rejected';
  return null;
}

interface Held extends ModelKeyHold { refusals: number; trial: boolean }

/** In memory only: a restarted process finds out again with one call. */
const holds = new Map<string, Held>();

const view = ({ reason, since, retryAt }: Held): ModelKeyHold => ({ reason, since, retryAt });

/** The hold on this key, until a call with it is answered. Null when there is none. */
export function modelKeyHold(key: string | undefined): ModelKeyHold | null {
  const held = key ? holds.get(key) : undefined;
  return held ? view(held) : null;
}

/** Call before the model. Throws while the key is held; lets one trial through when the hold is up. */
export function beginModelCall(key: string): void {
  const held = holds.get(key);
  if (!held) return;
  const now = Date.now();
  if (now < held.retryAt) throw new ModelKeyHeld(view(held));
  held.trial = true;
  held.retryAt = now + TRIAL_MS;
}

/** The provider answered with this key: any hold is over. */
export function modelCallAnswered(key: string): void {
  holds.delete(key);
}

/** Start or lengthen the hold when `err` is a refusal of the key; null when it is another failure. */
export function modelCallRefused(key: string, err: unknown): ModelKeyHeld | null {
  const reason = modelRefusalReason(err);
  if (!reason) return null;
  const now = Date.now();
  const held = holds.get(key);
  // A call that was already out when the hold began: it is the same refusal.
  if (held && !held.trial) return new ModelKeyHeld(view(held));
  const refusals = (held?.refusals ?? 0) + 1;
  const next: Held = {
    reason,
    since: held?.since ?? now,
    retryAt: now + Math.min(MODEL_HOLD_MAX_MS, MODEL_HOLD_BASE_MS * 2 ** (refusals - 1)),
    refusals,
    trial: false,
  };
  holds.set(key, next);
  return new ModelKeyHeld(view(next), !held);
}
