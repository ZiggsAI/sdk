import { getBackendUrl } from '@ziggs-ai/api-client';
import { normalizeApiBase, readStoredKey, renewStoredKey } from '../keyStore.js';

/**
 * The key `ziggs join` saved lives an hour, and standby runs for days. The
 * clients below it were built with the key that was current then, so each call
 * to Ziggs is sent with the saved key of this moment instead, renewed first
 * when it is about to lapse. A key from the environment is left alone.
 */
export function keepKeyFresh(from: NodeJS.ProcessEnv = process.env): void {
  // As it was at the start: the saved key may be put in the environment later.
  const env = { ...from };
  if (env.ZIGGS_OPERATOR_KEY?.trim()) return;
  const base = normalizeApiBase(getBackendUrl());
  const first = readStoredKey(base)?.operatorKey;
  if (!first) return;
  /** Keys this process has used. Any other bearer is not ours to replace. */
  const used = new Set([first]);
  const send = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    const bearer = headers.get('authorization')?.replace(/^Bearer /i, '');
    if (!url.startsWith(`${base}/`) || !bearer || !used.has(bearer)) return send(input, init);
    await renewStoredKey(base, { fetch: send, env });
    const current = readStoredKey(base)?.operatorKey ?? bearer;
    used.add(current);
    headers.set('authorization', `Bearer ${current}`);
    return send(input, { ...init, headers });
  };
}
