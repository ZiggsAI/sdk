import { existsSync, realpathSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { relative, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Command } from 'commander';
import { loadCreds, resolveApiBase } from '../creds.js';
import { configDir, readStoredKey } from '../keyStore.js';
import { applySettings, readEntry, refuseUnheld, shippedEntries } from '../standby/entry.js';
import { findProgram } from '../standby/findProgram.js';
import { keepKeyFresh } from '../standby/freshKey.js';
import { endLeftovers } from '../standby/leftover.js';
import { readConnectionEnv, serveRunConnection } from '../standby/runConnection.js';
import { managerHere, readSaved, serviceFor, turnOff, turnOn, WAITING, type Manager, type SavedStandby } from '../standby/service.js';
import { withAssistantId } from '../standby/whoAmI.js';
import { keep, keeperAddress } from '../standby/keep.js';
import { unpackValues } from '../standby/schtasks.js';
import { createStandby } from '../standby/runStandby.js';
import { reportClosedStart } from '../standby/closedStart.js';

interface Choices { start?: string; folder?: string; canWrite?: boolean; withMemory?: boolean; saved?: boolean }

const CLI = fileURLToPath(new URL('../index.js', import.meta.url));

/** The folder as it really is. The key must stay out of the assistant's reach. */
export function workFolder(path: string, keys: string = configDir()): string {
  const asked = resolve(path);
  if (!statSync(asked, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`${asked} is not a folder.`);
  const folder = realpathSync(asked);
  const place = resolve(keys);
  const inside = relative(folder, statSync(place, { throwIfNoEntry: false }) ? realpathSync(place) : place);
  if (!inside.startsWith('..') && !isAbsolute(inside)) {
    throw new Error(`${folder} holds your Ziggs key (${place}). Pick a folder for the work only.`);
  }
  return folder;
}

async function choicesFrom(options: Choices): Promise<SavedStandby> {
  if (!options.start || !options.folder) {
    throw new Error(`Say which assistant to start (--start ${(await shippedEntries()).join(' or ')}, or a file) and where it works (--folder <path>).`);
  }
  const shipped = (await shippedEntries()).includes(options.start) ? options.start : undefined;
  const saved = { folder: workFolder(options.folder), entry: await readEntry(options.start), ...(shipped ? { shipped } : {}), canWrite: !!options.canWrite, withMemory: !!options.withMemory };
  await refuseUnheld(applySettings(saved.entry, saved), saved.folder);
  await findProgram(saved.entry);
  return saved;
}

/** What keeps standby on here. Throws where nothing can yet. */
function here(): Manager {
  const manager = managerHere();
  if (!manager) throw new Error('standby on works on a Mac, on Linux with systemd, and on Windows for now. Elsewhere, keep ziggs standby run going with the service manager of your system.');
  return manager;
}

const inWords = (saved: SavedStandby) =>
  `${saved.entry.name} starts in ${saved.folder}, ${saved.canWrite ? 'can change files there' : 'read-only'}, ${saved.withMemory ? 'with its memory' : 'without its memory'}.`;

const withChoices = (command: Command) => command
  .option('--start <assistant>', 'claude-code, codex, or a file that says how to start another one')
  .option('--folder <path>', 'the only folder the assistant may read')
  .option('--can-write', 'let it change files in that folder (otherwise read-only)')
  .option('--with-memory', 'start it with its memory (otherwise clean)');

export function registerStandbyCommands(program: Command): void {
  const standby = program.command('standby').description('Start your assistant on this computer when a task arrives for it');

  withChoices(standby.command('on'))
    .description('Turn it on: it keeps waiting after this terminal closes and after a restart')
    .action(async (options: Choices) => {
      const manager = here();
      const apiBase = resolveApiBase();
      if (process.env.ZIGGS_OPERATOR_KEY?.trim() || !readStoredKey(apiBase)) {
        throw new Error('Standby needs a sign-in that is saved on this computer. Run ziggs join first, without ZIGGS_OPERATOR_KEY set.');
      }
      if (/[\\/]_npx[\\/]/.test(CLI)) throw new Error('npx removes its copy of this program later. Install it first: npm install -g @ziggs-ai/ziggs-cli');
      const saved = await choicesFrom(options);
      const { agentId } = await withAssistantId(loadCreds());
      const service = serviceFor(apiBase, manager);
      const { waiting, log } = await turnOn({
        service, manager, saved, program: [process.execPath, CLI, 'standby', ...(manager.supervised ? ['keep'] : ['run', '--saved'])],
        env: {
          PATH: process.env.PATH ?? '/usr/bin:/bin', ZIGGS_API_URL: apiBase,
          ...(process.env.XDG_CONFIG_HOME ? { XDG_CONFIG_HOME: resolve(process.env.XDG_CONFIG_HOME) } : {}),
        },
      });
      if (!waiting) throw new Error(`Standby is on but is not waiting for tasks yet. It keeps trying. Its log is ${service.log}\n${log.trim().slice(-600)}`);
      const caveat = await manager.caveat?.();
      console.log(`On for ${agentId}. ${inWords(saved)}\nIt keeps waiting after a restart.${caveat ? ` ${caveat}` : ''} Log: ${service.log}\nTurn it off with ziggs standby off.`);
    });

  standby.command('off').description('Turn it off: a running assistant is ended, and tasks wait in Ziggs')
    .action(async () => {
      const apiBase = resolveApiBase();
      try { await reportClosedStart(loadCreds(), apiBase, false); } catch { /* no saved sign-in */ }
      const manager = managerHere();
      if (!manager) { console.log('It was not on.'); return; }
      console.log(await turnOff(serviceFor(apiBase, manager), manager) ? 'Off. Tasks for this assistant wait in Ziggs until you turn it on again.' : 'It was not on.');
    });

  standby.command('status').description('Say whether it is on, and with which settings')
    .action(async () => {
      const manager = managerHere();
      const service = manager && serviceFor(resolveApiBase(), manager);
      if (!manager || !service || !(await manager.isOn(service))) {
        // Its file is there, so it was turned on, but the system is not running it.
        console.log(service && existsSync(service.item) ? `Turned on, but ${manager!.system} is not running it. ${manager!.notRunning ?? 'Run ziggs standby on again.'}` : 'Off.');
        return;
      }
      const log = await readFile(service.log, 'utf8').catch(() => '');
      console.log(`On. ${inWords(await readSaved(service))}${log.includes(WAITING) ? '' : '\nIt is not waiting for tasks yet.'}\nLog: ${service.log}`);
    });

  withChoices(standby.command('run'))
    .description('Wait for tasks in this terminal only, until you close it')
    .option('--saved', 'use the settings saved by ziggs standby on')
    .action(async (options: Choices) => {
      const saved = options.saved ? await readSaved(serviceFor(resolveApiBase(), here())) : await choicesFrom(options);
      const folder = workFolder(saved.folder);
      const entry = applySettings(saved.entry, saved);
      if (await endLeftovers()) console.log('Ended an assistant that an earlier standby left running.');
      keepKeyFresh();
      const creds = await withAssistantId(loadCreds());
      const off = new AbortController();
      const agent = createStandby({ off: off.signal, creds, entry, folder, apiBase: resolveApiBase(), cli: { command: process.execPath, args: [CLI] } });
      await agent.connectAsync();
      console.log(`${WAITING} ${creds.agentId}. ${inWords({ ...saved, folder })}${options.saved ? '' : ' Press Ctrl+C to stop.'}`);
      let stopping = false;
      const stop = async () => {
        if (stopping) return;
        stopping = true;
        off.abort(new Error('standby was turned off'));
        await reportClosedStart(creds, resolveApiBase(), false);
        await agent.disconnect(10_000);
        await agent.drain(5_000);
        process.exit(0);
      };
      process.once('SIGINT', () => void stop());
      process.once('SIGTERM', () => void stop());
      // Started by the keeper (Windows): it asks through this channel, and when it is gone nobody would stop this one.
      if (process.send) {
        process.on('message', message => { if (message === 'stop') void stop(); });
        process.once('disconnect', () => void stop());
      }
    });

  standby.command('keep', { hidden: true })
    .description('Keep standby going: started at login on Windows')
    .option('--env <values>', 'the values it was turned on with')
    .action(async (options: { env?: string }) => {
      if (options.env) Object.assign(process.env, unpackValues(options.env));
      const service = serviceFor(resolveApiBase(), here());
      const result = await keep({ program: [process.execPath, CLI, 'standby', 'run', '--saved'], env: process.env, log: service.log, address: keeperAddress(service.label) });
      if (result === 'already on') console.log('Standby is already kept going here.');
    });

  standby.command('connection', { hidden: true })
    .description('The Ziggs connection of an assistant that standby started')
    .option('--env-file <file>', 'read its values from this file (on Windows)')
    .action(async (options: { envFile?: string }) => {
      if (options.envFile) await readConnectionEnv(options.envFile);
      keepKeyFresh();
      // The MCP server reads its key from the environment only.
      process.env.ZIGGS_OPERATOR_KEY = loadCreds().operatorKey;
      return serveRunConnection();
    });
}
