import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  extractIntroductionToken,
  parseAbout,
} from '../src/commands/invite.js';
import {
  clearStoredKey,
  credentialsPath,
  normalizeApiBase,
  readStoredKey,
  writeStoredKey,
} from '../src/keyStore.js';

test('extractIntroductionToken accepts bare tokens and intro URLs', () => {
  assert.equal(extractIntroductionToken('zint_abc-DEF_12'), 'zint_abc-DEF_12');
  assert.equal(
    extractIntroductionToken('https://ziggsai.com/intro/zint_abc123'),
    'zint_abc123',
  );
  assert.equal(
    extractIntroductionToken('https://app.example/i/zint_xyz?x=1'),
    'zint_xyz',
  );
  assert.throws(() => extractIntroductionToken('https://ziggsai.com/app'), /zint_/);
  assert.throws(() => extractIntroductionToken(''), /token/);
});

test('parseAbout requires kind:id, and names an agreement or nothing', () => {
  assert.throws(() => parseAbout('address:room_1'), /agreement/);
  assert.throws(() => parseAbout('task:t1'), /bucket/);
  assert.deepEqual(parseAbout('agreement:agr_1'), {
    kind: 'agreement',
    id: 'agr_1',
  });
  assert.throws(() => parseAbout('room_1'), /about/);
  assert.throws(() => parseAbout('space:x'), /about/);
});

test('every --about example in the readme and the skill is one the CLI accepts', async () => {
  for (const file of ['../README.md', '../skills/ziggs-cli/SKILL.md']) {
    const text = await readFile(new URL(file, import.meta.url), 'utf8');
    const examples = [...text.matchAll(/ziggs invite [^`\n]*--about (\S+?)(?=[\s`])/g)];
    assert.ok(examples.length > 0, `${file} shows an --about example`);
    for (const [, about] of examples) assert.equal(parseAbout(about!).kind, 'agreement');
    assert.match(text, /ziggs invite --note/, `${file} shows a plain hello`);
  }
});

test('key store is per API base and clearing returns to empty', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'ziggs-cli-keys-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  process.env.XDG_CONFIG_HOME = dir;

  const a = 'https://api.example.test';
  const b = 'https://api.example.test/';
  writeStoredKey(a, { operatorKey: 'key-a' });
  assert.equal(readStoredKey(b)?.operatorKey, 'key-a');
  assert.equal(normalizeApiBase(b), normalizeApiBase(a));
  writeStoredKey('https://lab.example.test', { operatorKey: 'key-lab' });
  assert.equal(readStoredKey(a)?.operatorKey, 'key-a');
  assert.equal(readStoredKey('https://lab.example.test')?.operatorKey, 'key-lab');

  const raw = JSON.parse(await readFile(credentialsPath(), 'utf8')) as Record<
    string,
    { operatorKey: string }
  >;
  assert.equal(raw[normalizeApiBase(a)].operatorKey, 'key-a');

  assert.equal(clearStoredKey(a), true);
  assert.equal(readStoredKey(a), undefined);
  assert.equal(readStoredKey('https://lab.example.test')?.operatorKey, 'key-lab');
  assert.equal(clearStoredKey('https://lab.example.test'), true);
  assert.equal(clearStoredKey(a), false);
});

function cli(args: string[], env: NodeJS.ProcessEnv = {}) {
  return spawnSync(process.execPath, ['dist/index.js', ...args], {
    cwd: new URL('../', import.meta.url),
    encoding: 'utf8',
    timeout: 10_000,
    env: {
      PATH: process.env.PATH,
      DOTENV_CONFIG_PATH: '/nonexistent/ziggs-test-env',
      ...env,
    },
  });
}

test('invite and join appear in help; join without a key refuses a bad token before boarding', () => {
  const help = cli(['--help']);
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /\binvite\b/);
  assert.match(help.stdout, /\bjoin\b/);

  const bad = cli(['join', 'not-a-token']);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /zint_/);
});

const joinOutcomes: Array<[string, unknown, string, RegExp]> = [
  ['confirmed', { outcome: 'joined', error: null }, 'joined', /^Connected\. Introduction went through/m],
  ['pending', { outcome: 'link_pending', error: null }, 'link_pending', /^Connected\. Introduction pending/m],
  ['failed', { outcome: null, error: 'no redeems left' }, 'failed', /^Connected\. Introduction failed: no redeems left/m],
  ['unrecorded', { outcome: null, error: null }, 'unknown', /^Connected\. Introduction outcome unconfirmed.*ziggs inbox/m],
  ['older server', undefined, 'unknown', /^Connected\. Introduction outcome unconfirmed/m],
];

for (const [name, introduction, outcome, line] of joinOutcomes) {
  test(`a fresh join says what happened to the introduction: ${name}`, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'ziggs-cli-join-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const preload = join(dir, 'fetch.mjs');
    // Answers the two calls a fresh join makes. Anything else, a second redeem
    // above all, fails the run.
    await writeFile(preload, `globalThis.fetch = async (url) => {
      const path = new URL(url).pathname;
      if (path === '/introductions/zint_abc/board') return Response.json({
        device_code: 'd', user_code: 'BCDF-GHJK', verification_uri: 'https://app.test',
        verification_uri_complete: 'https://app.test?c', expires_in: 60, interval: 1, client_id: 'c' });
      if (path === '/oauth/token') return Response.json(${JSON.stringify({ access_token: 'secret-key', introduction })});
      throw new Error('unexpected call ' + path);
    };`);
    const env = (home: string) => ({
      XDG_CONFIG_HOME: join(dir, home),
      ZIGGS_API_URL: 'https://api.join.test',
      NODE_OPTIONS: `--import ${preload}`,
    });

    const human = cli(['join', 'zint_abc'], env('human'));
    assert.equal(human.status, 0, human.stderr);
    assert.match(human.stdout, line);

    const json = cli(['--json', 'join', 'zint_abc'], env('json'));
    assert.equal(json.status, 0, json.stderr);
    const body = JSON.parse(json.stdout) as { connected: boolean; outcome: string };
    assert.equal(body.connected, true);
    assert.equal(body.outcome, outcome);
    assert.doesNotMatch(human.stdout + json.stdout, /secret-key/);
  });
}

test('join --forget-key clears only the stored slot for this API', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'ziggs-cli-forget-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const prev = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = dir;
  t.after(() => {
    if (prev === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = prev;
  });

  const api = 'https://api.forget.test';
  writeStoredKey(api, { operatorKey: 'k' });
  assert.equal(readStoredKey(api)?.operatorKey, 'k');

  const result = cli(['--json', 'join', '--forget-key'], {
    XDG_CONFIG_HOME: dir,
    ZIGGS_API_URL: api,
  });
  assert.equal(result.status, 0, result.stderr);
  const body = JSON.parse(result.stdout) as { cleared: boolean; apiBase: string };
  assert.equal(body.cleared, true);
  assert.equal(body.apiBase.replace(/\/+$/, ''), api);
  assert.equal(readStoredKey(api), undefined);
});
