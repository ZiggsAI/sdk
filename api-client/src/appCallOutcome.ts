import { ApiError } from './types.js';

/**
 * The call left and no clear answer came back, so what it asked for may have
 * happened. Nothing below the agent may send it again: whether to is the
 * agent's choice, after it has looked.
 */
export class ToolOutcomeUnknownError extends Error {
  readonly outcome = 'unknown';
  readonly code = 'APP_CALL_UNKNOWN';

  constructor(tool: string, detail: string = MAY_HAVE_HAPPENED, options?: { cause?: unknown }) {
    super(`The outcome of "${tool}" is unknown. ${detail}`, options);
    this.name = 'ToolOutcomeUnknownError';
  }
}

const MAY_HAVE_HAPPENED =
  'No clear answer came back, so the change may have happened or may still take effect. ' +
  'It was not sent again. Check in the app before you send it again.';

/** What an MCP client raises by itself: closed, timed out, or what came back was no reply (-1). */
const MCP_NO_REPLY = new Set([-32000, -32001, -1]);

/** The connection was never made, so nothing was sent. */
const NEVER_CONNECTED = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
]);

type Raised = { code?: unknown; status?: unknown; data?: unknown; message?: string; cause?: unknown };

/** Ziggs's own word that the app never gave it a clear answer. */
function ziggsSaysUnknown(error: Raised): boolean {
  return error.code === 'APP_CALL_UNKNOWN' ||
    (error.data as { outcome?: unknown } | undefined)?.outcome === 'unknown';
}

/** A body Ziggs wrote, as opposed to a page from something in front of it. */
function writtenByZiggs(body: string | undefined): boolean {
  try {
    const parsed = JSON.parse(body ?? '') as { error?: unknown; message?: unknown } | null;
    return !!(parsed?.error ?? parsed?.message);
  } catch {
    return false;
  }
}

/**
 * Whether an error raised by a sent call is an answer to it. Everything not
 * recognised here leaves open that the app did what it was asked.
 */
function isAnswer(error: Raised): boolean {
  if (ziggsSaysUnknown(error)) return false;
  // Ziggs says so itself when an app's answer was lost, so any other error it wrote is one.
  if (error instanceof ApiError)
    return (error.status < 500 && error.status !== 408) || writtenByZiggs(error.body);
  // The MCP client's errors: a JSON-RPC code below zero, an HTTP status above it.
  if (typeof error.code === 'number')
    return error.code < 0
      ? !MCP_NO_REPLY.has(error.code)
      : error.code >= 400 && error.code < 500 && error.code !== 408;
  // A named refusal from the gateway.
  if (typeof error.code === 'string' && typeof error.status === 'number') return true;
  const code = error.code ?? (error.cause as Raised | undefined)?.code;
  return NEVER_CONNECTED.has(code as string);
}

/**
 * Send one app call, once. Any call may change data, whatever its name says,
 * so a lost answer is raised as {@link ToolOutcomeUnknownError}, never repeated.
 */
export async function sendAppCallOnce<T>(tool: string, send: () => Promise<T>): Promise<T> {
  try {
    return await send();
  } catch (raised) {
    const error = raised as Raised;
    if (error instanceof ToolOutcomeUnknownError || isAnswer(error)) throw raised;
    const said = ziggsSaysUnknown(error) ? error.message?.replace(/^MCP error -?\d+: /, '') : undefined;
    throw new ToolOutcomeUnknownError(tool, said, { cause: raised });
  }
}
