import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { withWorkExecution, type WorkExecutionContext } from '@ziggs-ai/api-client';
import { startStdioServer } from '@ziggs-ai/ziggs-mcp/server';
import { onWindows } from './processes.js';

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
  const mcpConfig = join(folder, 'connection.json');
  const command = [input.cli.command, ...input.cli.args, 'standby', 'connection'];
  let connection: string;
  if (onWindows()) {
    // A .cmd file cannot hold these values safely: cmd.exe reads its lines itself. So they are in a file of their own.
    const values = join(folder, 'connection-env.json');
    await writeFile(values, JSON.stringify(env), { mode: 0o600 });
    connection = join(folder, 'ziggs-connection.cmd');
    const word = (text: string) => `"${text.replace(/%/g, '%%')}"`;
    await writeFile(connection, `@echo off\r\n${[...command, '--env-file', values].map(word).join(' ')}\r\n`);
    // Claude Code starts a .cmd only through cmd.exe.
    await writeFile(mcpConfig, JSON.stringify({ mcpServers: { ziggs: { command: process.env.ComSpec || 'cmd.exe', args: ['/d', '/c', connection] } } }), { mode: 0o600 });
    return { connection, mcpConfig };
  }
  connection = join(folder, 'ziggs-connection');
  await writeFile(connection, [
    '#!/bin/sh',
    ...Object.entries(env).map(([name, value]) => `export ${name}=${quoted(value)}`),
    `exec ${command.map(quoted).join(' ')}`,
    '',
  ].join('\n'), { mode: 0o700 });
  await writeFile(mcpConfig, JSON.stringify({ mcpServers: { ziggs: { command: connection } } }), { mode: 0o600 });
  return { connection, mcpConfig };
}

/** The values a Windows connection file names, put into the environment. */
export async function readConnectionEnv(file: string, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  Object.assign(env, JSON.parse(await readFile(file, 'utf8')) as Record<string, string>);
}

export async function serveRunConnection(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const raw = env[RUN_ENV];
  if (!raw) throw new Error('This is started by `ziggs standby run` for the assistant it starts.');
  const run = JSON.parse(raw) as WorkExecutionContext;
  if (!run?.contextId || !run.attemptId) throw new Error('The run this connection belongs to is missing.');
  await withWorkExecution(run, () => startStdioServer());
}
