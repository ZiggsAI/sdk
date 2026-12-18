import { access } from 'node:fs/promises';
import { homedir, userInfo } from 'node:os';
import { join, resolve } from 'node:path';
import type { Manager, Run } from './service.js';

/** One word of a unit file: quoted, and with nothing systemd would fill in. Only ExecStart= fills in `$`. */
export const unitWord = (text: string, command = true) => {
  const quoted = text.replace(/[\\"]/g, c => `\\${c}`).replace(/\n/g, '\\n').replace(/%/g, '%%');
  return `"${command ? quoted.replace(/\$/g, '$$$$') : quoted}"`;
};

const units = () => join(process.env.XDG_CONFIG_HOME?.trim() ? resolve(process.env.XDG_CONFIG_HOME) : join(homedir(), '.config'), 'systemd', 'user');

/** Linux: a user service of systemd. */
export function systemd(run: Run, lingers: (user: string) => Promise<boolean> = user => access(join('/var/lib/systemd/linger', user)).then(() => true, () => false)): Manager {
  const systemctl = (...args: string[]) => run('systemctl', ['--user', ...args]);
  const unit = (label: string) => `${label}.service`;
  return {
    system: 'systemd',
    itemPath: label => join(units(), unit(label)),
    item(service, program, env) {
      const log = service.log.replace(/%/g, '%%');
      return `[Unit]
Description=Ziggs standby: starts your assistant when a task arrives for it

[Service]
ExecStart=${program.map(word => unitWord(word)).join(' ')}
${Object.entries(env).map(([key, value]) => `Environment=${unitWord(`${key}=${value}`, false)}`).join('\n')}
Restart=always
RestartSec=30
# Standby is told first, so it can end the assistant and say so. What is left after that is ended too.
KillMode=mixed
TimeoutStopSec=30
StandardOutput=append:${log}
StandardError=append:${log}

[Install]
WantedBy=default.target
`;
    },
    async isOn(service) {
      const [enabled, active] = await Promise.all([systemctl('is-enabled', '--quiet', unit(service.label)), systemctl('is-active', '--quiet', unit(service.label))]);
      return enabled.ok || active.ok;
    },
    async start(service) {
      const reload = await systemctl('daemon-reload');
      return reload.ok ? systemctl('enable', '--now', unit(service.label)) : reload;
    },
    // Waits until it has stopped.
    async stop(service) {
      const stopped = await systemctl('disable', '--now', unit(service.label));
      if (!stopped.ok) throw new Error(`Standby did not stop: ${stopped.output}. Try ziggs standby off again.`);
    },
    // Without lingering, systemd stops a person's services when their last session ends, and starts them only at their next login.
    async caveat() {
      return await lingers(userInfo().username) ? undefined
        : 'It stops when you log out, and starts again when you log in. To keep it on without a login: loginctl enable-linger';
    },
  };
}
