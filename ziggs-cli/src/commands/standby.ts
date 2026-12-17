import { realpathSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Command } from 'commander';
import { loadCreds, resolveApiBase } from '../creds.js';
import { applySettings, readEntry } from '../standby/entry.js';
import { keepKeyFresh } from '../standby/freshKey.js';
import { serveRunConnection } from '../standby/runConnection.js';
import { withAssistantId } from '../standby/whoAmI.js';
import { createStandby } from '../standby/runStandby.js';

export function registerStandbyCommands(program: Command): void {
  const standby = program.command('standby').description('Start your assistant on this computer when a task arrives for it');
  standby.command('run')
    .description('Wait for tasks in this terminal, and start the assistant for each')
    .requiredOption('--start <file>', 'JSON file that says how to start the assistant')
    .requiredOption('--folder <path>', 'the only folder the assistant may read')
    .option('--can-write', 'let it change files in that folder (otherwise read-only)')
    .option('--with-memory', 'start it with its memory (otherwise clean)')
    .action(async (options: { start: string; folder: string; canWrite?: boolean; withMemory?: boolean }) => {
      let folder = resolve(options.folder);
      if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`${folder} is not a folder.`);
      folder = realpathSync(folder);
      const entry = applySettings(await readEntry(resolve(options.start)), { canWrite: !!options.canWrite, withMemory: !!options.withMemory });
      keepKeyFresh();
      const creds = await withAssistantId(loadCreds());
      const off = new AbortController();
      const agent = createStandby({
        off: off.signal, creds, entry, folder, apiBase: resolveApiBase(),
        cli: { command: process.execPath, args: [fileURLToPath(new URL('../index.js', import.meta.url))] },
      });
      await agent.connectAsync();
      console.log(`Waiting for tasks for ${creds.agentId}. ${entry.name} starts in ${folder}, ${options.canWrite ? 'can change files there' : 'read-only'}. Press Ctrl+C to stop.`);
      const stop = async () => {
        off.abort(new Error('standby was turned off'));
        await agent.disconnect(10_000);
        await agent.drain(5_000);
        process.exit(0);
      };
      process.once('SIGINT', () => void stop());
      process.once('SIGTERM', () => void stop());
    });
  standby.command('connection', { hidden: true })
    .description('The Ziggs connection of an assistant that standby started')
    .action(() => {
      keepKeyFresh();
      // The MCP server reads its key from the environment only.
      process.env.ZIGGS_OPERATOR_KEY = loadCreds().operatorKey;
      return serveRunConnection();
    });
}
