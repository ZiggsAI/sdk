import { getBackendUrl } from '../utils/urlUtils.js';
import { throwApiError } from '../shared/apiError.js';
import { buildOperatorHeaders } from './operatorHeaders.js';

export type ReachSearchHow = 'meaning' | 'words' | 'unavailable';

/** Short hit. Thread hits name message_read; task/file hits use open. */
export interface ReachSearchHit {
  id: string;
  kind: string;
  title: string | null;
  /** When the matching row was written (ISO). */
  updated?: string | null;
  /**
   * When open does not take this id: the call that reads the match
   * (ZIG-2784 — thread hits are the matching message).
   */
  readWith?: { call: 'message_read'; id: string };
}

export interface ReachSearchResult {
  items: ReachSearchHit[];
  tasks: ReachSearchHit[];
  files: ReachSearchHit[];
  how: ReachSearchHow;
}

function hit(row: Partial<ReachSearchHit> & Record<string, unknown> | null | undefined): ReachSearchHit | null {
  if (!row || typeof row.id !== 'string' || !row.id) return null;
  const out: ReachSearchHit = {
    id: row.id,
    kind: typeof row.kind === 'string' ? row.kind : '',
    title: typeof row.title === 'string' ? row.title : null,
  };
  if (typeof row.updated === 'string') out.updated = row.updated;
  else if (row.updated === null) out.updated = null;
  const readWith = row.readWith;
  if (
    readWith &&
    typeof readWith === 'object' &&
    (readWith as { call?: string }).call === 'message_read' &&
    typeof (readWith as { id?: string }).id === 'string'
  ) {
    out.readWith = {
      call: 'message_read',
      id: (readWith as { id: string }).id,
    };
  }
  return out;
}

function hits(rows: unknown): ReachSearchHit[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .map((row) => hit(row as Partial<ReachSearchHit> & Record<string, unknown>))
    .filter((row): row is ReachSearchHit => !!row);
}

/**
 * GET /reach/search — threads, tasks and files the caller may read, best first.
 * Grants filter the search; this client keeps the short hit only.
 */
export class ReachSearchClient {
  private readonly operatorKey: string;
  private readonly agentId?: string;
  private readonly baseUrl: string;

  constructor(operatorKey: string, agentId?: string, baseUrl?: string) {
    if (!operatorKey) throw new Error('ReachSearchClient: operatorKey is required');
    this.operatorKey = operatorKey;
    this.agentId = agentId;
    this.baseUrl = baseUrl || getBackendUrl();
  }

  async search(q: string, options: { limit?: number } = {}): Promise<ReachSearchResult> {
    const asked = q.trim();
    if (!asked) throw new Error('q is required');
    const params = new URLSearchParams({ q: asked });
    if (typeof options.limit === 'number') params.set('limit', String(options.limit));
    const res = await fetch(`${this.baseUrl}/reach/search?${params}`, {
      headers: buildOperatorHeaders(this.operatorKey, this.agentId),
    });
    const body = await res.text().catch(() => '');
    if (!res.ok) {
      throwApiError(res, body, `ReachSearchClient.search failed: ${res.status}`);
    }
    const parsed = JSON.parse(body) as {
      items?: unknown;
      tasks?: unknown;
      files?: unknown;
      how?: ReachSearchHow;
    };
    const how =
      parsed.how === 'meaning' || parsed.how === 'words' || parsed.how === 'unavailable'
        ? parsed.how
        : 'unavailable';
    return {
      items: hits(parsed.items),
      tasks: hits(parsed.tasks),
      files: hits(parsed.files),
      how,
    };
  }
}
