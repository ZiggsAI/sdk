import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { withWorkExecution, type WorkExecutionContext } from '@ziggs-ai/api-client';
import { startStdioServer } from '@ziggs-ai/ziggs-mcp/server';

const RUN_ENV = 'ZIGGS_STANDBY_RUN';

const quoted = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`;

/**
 * The Ziggs connection a started assistant gets, as one program to run. It
 * signs in as the same assistant, and everything it sends or makes belongs to
 * the run that started it, so the server knows what it came from. Kept in a
 * file: what is on a command line, every program on the computer can read.
 */
export async function writeRunConnection(folder: string, input: {
  run: WorkExecutionContext;
  /** Only a key from the environment. A saved one is read where `ziggs join` put it, and renewed there. */
  operatorKey?: string;
  agentId: string;
  apiBase: string;
  cli: { command: string; args: string[] };
}): Promise<{ connection: string; mcpConfig: string }> {
  const env: Record<string, string> = {
    ...(input.operatorKey ? { ZIGGS_OPERATOR_KEY: input.operatorKey } : {}),
    ...(process.env.XDG_CONFIG_HOME ? { XDG_CONFIG_HOME: resolve(process.env.XDG_CONFIG_HOME) } : {}),
    ZIGGS_AGENT_ID: input.agentId,
    ZIGGS_API_URL: input.apiBase,
    [RUN_ENV]: JSON.stringify(input.run),
  };
  const connection = join(folder, 'ziggs-connection');
  const mcpConfig = join(folder, 'connection.json');
  await writeFile(connection, [
    '#!/bin/sh',
    ...Object.entries(env).map(([name, value]) => `export ${name}=${quoted(value)}`),
    `exec ${[input.cli.command, ...input.cli.args, 'standby', 'connection'].map(quoted).join(' ')}`,
    '',
  ].join('\n'), { mode: 0o700 });
  await writeFile(mcpConfig, JSON.stringify({ mcpServers: { ziggs: { command: connection } } }), { mode: 0o600 });
  return { connection, mcpConfig };
}

export async function serveRunConnection(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const raw = env[RUN_ENV];
  if (!raw) throw new Error('This is started by `ziggs standby run` for the assistant it starts.');
  const run = JSON.parse(raw) as WorkExecutionContext;
  if (!run?.contextId || !run.attemptId) throw new Error('The run this connection belongs to is missing.');
  await withWorkExecution(run, () => startStdioServer());
}
