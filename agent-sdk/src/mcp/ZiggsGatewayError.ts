/**
 * Typed failure from the Ziggs MCP gateway. `code` is the stable
 * machine-readable reason — e.g. `GRANT_REVOKED`, `GRANT_EXPIRED`,
 * `GRANT_HOLDER_MISMATCH`, `GRANT_CONNECTION_MISMATCH` — so agent code can
 * branch ("revoked → tell the user and stop retrying" vs "network blip →
 * retry") instead of parsing transport-error prose.
 */
export class ZiggsGatewayError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'ZiggsGatewayError';
    this.code = code;
    this.status = status;
  }
}
