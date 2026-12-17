import type { Creds } from '@ziggs-ai/api-client';

/**
 * A real start, or turning the command off. A setting being on is not this
 * stamp: POST after the assistant process starts, DELETE when standby is off.
 */
export async function reportClosedStart(
  creds: Creds,
  apiBase: string,
  started: boolean,
): Promise<void> {
  if (!creds.agentId || !creds.operatorKey) return;
  const url = `${apiBase.replace(/\/$/, '')}/agents/${encodeURIComponent(creds.agentId)}/closed-start`;
  try {
    await fetch(url, {
      method: started ? 'POST' : 'DELETE',
      headers: {
        Authorization: `Bearer ${creds.operatorKey}`,
        'X-Agent-Id': creds.agentId,
      },
    });
  } catch {
    /* a missed stamp must not fail the task */
  }
}
