/**
 * The call left and no clear answer came back, so what it asked for may have
 * happened. Nothing below the agent may send it again: whether to is the
 * agent's choice, after it has looked.
 */
export class ToolOutcomeUnknownError extends Error {
  readonly outcome = 'unknown';

  constructor(tool: string, detail: string, options?: { cause?: unknown }) {
    super(`The outcome of "${tool}" is unknown. ${detail}`, options);
    this.name = 'ToolOutcomeUnknownError';
  }
}
