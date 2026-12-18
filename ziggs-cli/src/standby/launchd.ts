import { homedir } from 'node:os';
import { join } from 'node:path';
import { pause, type Manager, type Run } from './service.js';

const xml = (text: string) => text.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

/** A Mac: a login item of launchd. */
export function launchd(run: Run, uid: () => number = () => process.getuid!()): Manager {
  const launchctl = (...args: string[]) => run('/bin/launchctl', args);
  const target = (label: string) => `gui/${uid()}/${label}`;
  const isOn: Manager['isOn'] = async service => (await launchctl('print', target(service.label))).ok;
  return {
    system: 'your Mac',
    // macOS lists it under the signer of node, not under Ziggs, and a person can switch it off there.
    notRunning: 'In System Settings, General, Login Items & Extensions, turn on "Node.js Foundation" under Allow in the Background, then run ziggs standby on again.',
    async caveat() {
      return 'If your Mac asks, allow it in the background: it is listed as "Node.js Foundation". Switched off there, it does not start after a restart.';
    },
    itemPath: label => join(homedir(), 'Library', 'LaunchAgents', `${label}.plist`),
    item(service, program, env) {
      const strings = program.map(item => `    <string>${xml(item)}</string>`).join('\n');
      const pairs = Object.entries(env).map(([key, value]) => `    <key>${xml(key)}</key><string>${xml(value)}</string>`).join('\n');
      return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${service.label}</string>
  <key>ProgramArguments</key>
  <array>
${strings}
  </array>
  <key>EnvironmentVariables</key>
  <dict>
${pairs}
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>ExitTimeOut</key><integer>30</integer>
  <key>StandardOutPath</key><string>${xml(service.log)}</string>
  <key>StandardErrorPath</key><string>${xml(service.log)}</string>
</dict>
</plist>
`;
    },
    isOn,
    start: service => launchctl('bootstrap', `gui/${uid()}`, service.item),
    // bootout returns before it is gone: it ends a running assistant first.
    async stop(service) {
      await launchctl('bootout', target(service.label));
      for (let i = 0; i < 80; i++) {
        if (!(await isOn(service))) return;
        await pause(500);
      }
      throw new Error('Standby did not stop. Try ziggs standby off again.');
    },
  };
}
