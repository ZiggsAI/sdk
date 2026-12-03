import { getBackendUrl } from '../utils/urlUtils.js';
import { throwApiError } from '../shared/apiError.js';
import { buildOperatorHeaders } from './operatorHeaders.js';

export type ReachSearchHow = 'meaning' | 'words' | 'unavailable';

/** Title and id to open. Never the whole message, task or file. */
export interface ReachSearchHit {
  id: string;
  kind: string;
  title: string | null;
}

export interface ReachSearchResult {
  items: ReachSearchHit[];
  tasks: ReachSearchHit[];
  files: ReachSearchHit[];
  how: ReachSearchHow;
}

function hit(row: Partial<ReachSearchHit> | null | undefined): ReachSearchHit | null {
  if (!row || typeof row.id !== 'string' || !row.id) return null;
  return {
    id: row.id,
    kind: typeof row.kind === 'string' ? row.kind : '',
    title: typeof row.title === 'string' ? row.title : null,
  };
}

function hits(rows: unknown): ReachSearchHit[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => hit(row as Partial<ReachSearchHit>)).filter((row): row is ReachSearchHit => !!row);
}

/**
 * GET /reach/search — threads, tasks and files the caller may read, best first.
 * Grants filter the search; this client only keeps the short hit (id, kind, title).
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
