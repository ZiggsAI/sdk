import type { CapabilityParam } from './types.js';

/**
 * One search-text field across discovery tools. HTTP and most tools already
 * use `q`; agents still send `query` (agent_search) or `name` (people). Fold
 * those spellings onto `q` before strict validation so every surface accepts
 * the same first try without publishing three names on the wire schema.
 */
export const SEARCH_TEXT_ALIASES = ['query', 'name'] as const;

export const SEARCH_TEXT_PARAM: CapabilityParam = {
  type: 'string',
  required: true,
  description:
    'What to search for. Prefer `q`. `query` and `name` are accepted the same way.',
};

/** Non-empty search text from `q`, else `query`, else `name`. */
export function pickSearchText(
  args: Record<string, unknown>,
  label = 'q',
): string {
  for (const key of ['q', ...SEARCH_TEXT_ALIASES] as const) {
    const value = args[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  throw new Error(`${label} is required`);
}

/**
 * Move `query` / `name` onto `q` and drop the aliases so a strict schema that
 * only lists `q` still accepts older clients.
 */
export function foldSearchTextArgs(args: unknown): unknown {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return args;
  const next = { ...(args as Record<string, unknown>) };
  const hasQ = typeof next.q === 'string' && next.q.trim();
  if (!hasQ) {
    for (const key of SEARCH_TEXT_ALIASES) {
      const value = next[key];
      if (typeof value === 'string' && value.trim()) {
        next.q = value;
        break;
      }
    }
  }
  for (const key of SEARCH_TEXT_ALIASES) delete next[key];
  return next;
}

export const SEARCH_CAPABILITY_KEYS = new Set([
  'agent_search',
  'people',
  'reach_search',
  'artifact_find',
]);
