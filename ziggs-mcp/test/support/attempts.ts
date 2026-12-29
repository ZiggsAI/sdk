/** A fake Ziggs that gives out attempts, as the real one does, and leaves every other request to the test. */
export function answeringAttempts(rest: (url: unknown, init?: RequestInit) => Promise<Response>) {
  return async (url: unknown, init?: RequestInit): Promise<Response> => {
    if (!String(url).endsWith('/execution/attempt')) return rest(url, init);
    const contextId = new Headers(init?.headers).get('X-Ziggs-Execution');
    return Response.json(contextId ? { contextId, attemptId: `attempt-${contextId}` } : { ok: true });
  };
}
