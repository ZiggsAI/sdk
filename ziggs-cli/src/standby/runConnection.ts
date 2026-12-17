import { withWorkExecution, type WorkExecutionContext } from '@ziggs-ai/api-client';
import { startStdioServer } from '@ziggs-ai/ziggs-mcp/server';

const RUN_ENV = 'ZIGGS_STANDBY_RUN';

/**
 * The Ziggs connection a started assistant gets. It signs in as the same
 * assistant, and everything it sends or makes belongs to the run that started
 * it, so the server knows what it came from.
 */
export function runConnectionConfig(input: {
  run: WorkExecutionContext;
  operatorKey: string;
  agentId: string;
  apiBase: string;
  cli: { command: string; args: string[] };
}): Record<string, unknown> {
  return {
    mcpServers: {
      ziggs: {
        command: input.cli.command,
        args: [...input.cli.args, 'standby', 'connection'],
        env: {
          ZIGGS_OPERATOR_KEY: input.operatorKey,
          ZIGGS_AGENT_ID: input.agentId,
          ZIGGS_API_URL: input.apiBase,
          [RUN_ENV]: JSON.stringify(input.run),
        },
      },
    },
  };
}

export async function serveRunConnection(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const raw = env[RUN_ENV];
  if (!raw) throw new Error('This is started by `ziggs standby run` for the assistant it starts.');
  const run = JSON.parse(raw) as WorkExecutionContext;
  if (!run?.contextId || !run.attemptId) throw new Error('The run this connection belongs to is missing.');
  await withWorkExecution(run, () => startStdioServer());
}
