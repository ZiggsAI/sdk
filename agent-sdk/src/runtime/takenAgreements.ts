/**
 * Agreements this process's agents took with agreement_claim and have not yet
 * written under. The first message an agent sends under one of them runs in
 * that agreement's own execution instead of the run it was called from: a
 * task run's readers are fixed when it starts, and the agent it just took an
 * offer from is not among them.
 *
 * Only that first message crosses. Any other send keeps the run it is in, so
 * naming an agreement never widens the work in progress. The record is held in
 * memory: a restarted process forgets it, and the send then stays in its run.
 */
const taken = new Map<string, Set<string>>();

export function rememberTaken(agentId: string, agreementId: string): void {
  const ids = taken.get(agentId) ?? new Set<string>();
  ids.add(agreementId);
  taken.set(agentId, ids);
}

export function isTaken(agentId: string, agreementId: string): boolean {
  return taken.get(agentId)?.has(agreementId) ?? false;
}

export function forgetTaken(agentId: string, agreementId: string): void {
  const ids = taken.get(agentId);
  if (!ids) return;
  ids.delete(agreementId);
  if (!ids.size) taken.delete(agentId);
}

/** The agreement id of a claim answer, whatever shape the service returned. */
export function claimedAgreementId(result: unknown): string | null {
  if (!result || typeof result !== 'object') return null;
  const row = result as { agreementId?: unknown; agreement?: { agreementId?: unknown } };
  const id = row.agreement?.agreementId ?? row.agreementId;
  return typeof id === 'string' && id ? id : null;
}

/** For an agreement whose take gave a contact grant on an agent: that agent. */
const chatWith = new Map<string, string>();

export function rememberChat(agreementId: string, agentId: string): void {
  chatWith.set(agreementId, agentId);
}

/** The agent a taken agreement lets you write to, or null. */
export function chatCounterpart(agreementId: string): string | null {
  return chatWith.get(agreementId) ?? null;
}
