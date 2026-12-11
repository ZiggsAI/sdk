import { getBackendUrl } from '../utils/urlUtils.js';
import { throwApiError } from '../shared/apiError.js';
import { buildOperatorHeaders, withoutExecution } from './operatorHeaders.js';

/** What an interest is about: one thing by id, or a topic in plain words. */
export type InterestAbout =
  | { kind: 'thing'; thing: { kind: InterestThingKind; id: string } }
  | { kind: 'topic'; text: string };

export const INTEREST_THING_KINDS = ['thread', 'task', 'artifact', 'agreement'] as const;
export type InterestThingKind = (typeof INTEREST_THING_KINDS)[number];

export interface InterestView {
  interestId: string;
  makerId: string;
  about: InterestAbout;
  since: string | null;
  madeFor: { kind: 'task' | 'agreement'; id: string } | null;
  status: 'open' | 'stopped';
  createdAt: string;
  stoppedAt: string | null;
  stoppedBecause: 'owner' | 'ended' | null;
  /** True when you made it, or it was made for you. */
  mine: boolean;
}

export interface MakeInterestInput {
  thing?: { kind: InterestThingKind; id: string };
  topic?: string;
  since?: string;
  madeFor?: { kind: 'task' | 'agreement'; id: string };
}

/**
 * Interests (`/interests`): what someone wants to hear about. Making one
 * opens nothing it is about and owes nobody work. Who else may see it is a
 * read grant on it, given by whoever made it.
 */
export class InterestsClient {
  constructor(
    private readonly operatorKey: string,
    private readonly agentId?: string,
    private readonly baseUrl?: string,
  ) {
    if (!operatorKey) throw new Error('InterestsClient: operatorKey is required');
  }

  make(input: MakeInterestInput): Promise<{ interest: InterestView }> {
    return this.request('POST', '/interests', input, 'interest make');
  }

  list(opts: { status?: 'open' | 'stopped'; mine?: boolean } = {}): Promise<{ interests: InterestView[] }> {
    const query = new URLSearchParams();
    if (opts.status) query.set('status', opts.status);
    if (opts.mine) query.set('mine', 'true');
    const suffix = query.size ? `?${query}` : '';
    return this.request('GET', `/interests${suffix}`, undefined, 'interest list');
  }

  stop(interestId: string): Promise<{ interest: InterestView }> {
    return this.request('POST', `/interests/${encodeURIComponent(interestId)}/stop`, {}, 'interest stop');
  }

  private async request<T>(method: 'GET' | 'POST', path: string, body: unknown, label: string): Promise<T> {
    const headers = buildOperatorHeaders(
      this.operatorKey,
      this.agentId,
      body === undefined ? undefined : { 'content-type': 'application/json' },
    );
    const res = await fetch(`${this.baseUrl ?? getBackendUrl()}${path}`, {
      method,
      headers: withoutExecution(headers),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await res.text().catch(() => '');
    if (!res.ok) throwApiError(res, text, `${label} failed: ${res.status} ${res.statusText}`);
    return (text ? JSON.parse(text) : {}) as T;
  }
}
