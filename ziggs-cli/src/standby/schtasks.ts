import { join } from 'node:path';
import { configDir } from '../keyStore.js';
import { askKeeper, keeperAddress } from './keep.js';
import type { Manager, Run } from './service.js';

const xml = (text: string) => text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** One argument on a Windows command line, read back the way programs read theirs. */
export const windowsArgument = (arg: string) =>
  /^[^\s"]+$/.test(arg) ? arg : `"${arg.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, '$1$1')}"`;

/** The values standby needs, carried in one word that no command line reads into. */
export const packValues = (env: Record<string, string>) => Buffer.from(JSON.stringify(env), 'utf8').toString('base64');
export const unpackValues = (packed: string) => JSON.parse(Buffer.from(packed, 'base64').toString('utf8')) as Record<string, string>;

const STOP_MS = 45_000;

/**
 * Windows: a task of the Task Scheduler that starts at login. It only starts
 * the keeper, which starts standby again when it ends and stops it when asked.
 */
export function schtasks(run: Run, ask = askKeeper, user = () => `${process.env.USERDOMAIN ?? ''}\\${process.env.USERNAME ?? ''}`): Manager {
  const task = (label: string) => `\\Ziggs\\${label}`;
  const registered = async (label: string) => (await run('schtasks', ['/Query', '/TN', task(label)])).ok;
  return {
    system: 'Windows',
    supervised: true,
    itemEncoding: 'utf16le',
    itemPath: label => join(configDir(), `${label}.xml`),
    item(_service, program, env) {
      const [command, ...args] = [...program, '--env', packValues(env)];
      // conhost --headless runs it without a window.
      return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>Ziggs standby: starts your assistant when a task arrives for it</Description>
  </RegistrationInfo>
  <Triggers>
    <LogonTrigger>
      <Enabled>true</Enabled>
      <UserId>${xml(user())}</UserId>
    </LogonTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <UserId>${xml(user())}</UserId>
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <IdleSettings>
      <StopOnIdleEnd>false</StopOnIdleEnd>
      <RestartOnIdle>false</RestartOnIdle>
    </IdleSettings>
    <Enabled>true</Enabled>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>conhost.exe</Command>
      <Arguments>${xml(['--headless', windowsArgument(command!), ...args.map(windowsArgument)].join(' '))}</Arguments>
    </Exec>
  </Actions>
</Task>
`;
    },
    async isOn(service) {
      return await registered(service.label) || !!(await ask(keeperAddress(service.label), 'ping', 2_000));
    },
    async start(service) {
      const made = await run('schtasks', ['/Create', '/TN', task(service.label), '/XML', service.item, '/F']);
      return made.ok ? run('schtasks', ['/Run', '/TN', task(service.label)]) : made;
    },
    async stop(service) {
      // Asked, it ends a running assistant and says so first.
      if (!(await ask(keeperAddress(service.label), 'stop', STOP_MS))) await run('schtasks', ['/End', '/TN', task(service.label)]);
      if (await registered(service.label)) {
        const removed = await run('schtasks', ['/Delete', '/TN', task(service.label), '/F']);
        if (!removed.ok) throw new Error(`Standby did not stop: ${removed.output}. Try ziggs standby off again.`);
      }
    },
  };
}
