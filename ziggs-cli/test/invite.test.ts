import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import {
  extractIntroductionToken,
  parseAbout,
  waitingJoinNotice,
} from "../src/commands/invite.js";
import {
  clearStoredKey,
  credentialsPath,
  normalizeApiBase,
  readStoredKey,
  writeStoredKey,
} from "../src/keyStore.js";

test("extractIntroductionToken accepts bare tokens and intro URLs", () => {
  assert.equal(extractIntroductionToken("zint_abc-DEF_12"), "zint_abc-DEF_12");
  assert.equal(
    extractIntroductionToken("https://ziggsai.com/intro/zint_abc123"),
    "zint_abc123",
  );
  assert.equal(
    extractIntroductionToken("https://app.example/i/zint_xyz?x=1"),
    "zint_xyz",
  );
  assert.throws(
    () => extractIntroductionToken("https://ziggsai.com/app"),
    /zint_/,
  );
  assert.throws(() => extractIntroductionToken(""), /token/);
});

test("parseAbout requires kind:id, and names an agreement or nothing", () => {
  assert.throws(() => parseAbout("address:room_1"), /agreement/);
  assert.throws(() => parseAbout("task:t1"), /bucket/);
  assert.deepEqual(parseAbout("agreement:agr_1"), {
    kind: "agreement",
    id: "agr_1",
  });
  assert.throws(() => parseAbout("room_1"), /about/);
  assert.throws(() => parseAbout("space:x"), /about/);
});

test("every --about example in the readme and the skill is one the CLI accepts", async () => {
  for (const file of ["../README.md", "../skills/ziggs-cli/SKILL.md"]) {
    const text = await readFile(new URL(file, import.meta.url), "utf8");
    const examples = [
      ...text.matchAll(/ziggs invite [^`\n]*--about (\S+?)(?=[\s`])/g),
    ];
    assert.ok(examples.length > 0, `${file} shows an --about example`);
    for (const [, about] of examples)
      assert.equal(parseAbout(about!).kind, "agreement");
    assert.match(text, /ziggs invite --note/, `${file} shows a plain hello`);
  }
});

test("key store is per API base and clearing returns to empty", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "ziggs-cli-keys-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  process.env.XDG_CONFIG_HOME = dir;

  const a = "https://api.example.test";
  const b = "https://api.example.test/";
  writeStoredKey(a, { operatorKey: "key-a" });
  assert.equal(readStoredKey(b)?.operatorKey, "key-a");
  assert.equal(normalizeApiBase(b), normalizeApiBase(a));
  writeStoredKey("https://lab.example.test", { operatorKey: "key-lab" });
  assert.equal(readStoredKey(a)?.operatorKey, "key-a");
  assert.equal(
    readStoredKey("https://lab.example.test")?.operatorKey,
    "key-lab",
  );

  const raw = JSON.parse(await readFile(credentialsPath(), "utf8")) as Record<
    string,
    { operatorKey: string }
  >;
  assert.equal(raw[normalizeApiBase(a)].operatorKey, "key-a");

  assert.equal(clearStoredKey(a), true);
  assert.equal(readStoredKey(a), undefined);
  assert.equal(
    readStoredKey("https://lab.example.test")?.operatorKey,
    "key-lab",
  );
  assert.equal(clearStoredKey("https://lab.example.test"), true);
  assert.equal(clearStoredKey(a), false);
});

function cli(args: string[], env: NodeJS.ProcessEnv = {}, timeout = 10_000) {
  return spawnSync(process.execPath, ["dist/index.js", ...args], {
    cwd: new URL("../", import.meta.url),
    encoding: "utf8",
    timeout,
    env: {
      PATH: process.env.PATH,
      DOTENV_CONFIG_PATH: "/nonexistent/ziggs-test-env",
      ...env,
    },
  });
}

function jsonLines(stdout: string): unknown[] {
  return stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line) as unknown);
}

test("the waiting notice names the page and the code, and never the device secret", () => {
  const notice = waitingJoinNotice(
    {
      user_code: "WD4E-L6AK",
      verification_uri: "https://ziggsai.com/app/oauth/mcp-consent",
      verification_uri_complete:
        "https://ziggsai.com/app/oauth/mcp-consent?user_code=WD4E-L6AK",
      expires_in: 90,
    },
    Date.parse("2026-12-16T00:00:00.000Z"),
  );
  assert.equal(notice.state, "waiting");
  assert.equal(notice.userCode, "WD4E-L6AK");
  assert.equal(notice.expiresAt, "2026-12-16T00:01:30.000Z");
  assert.match(notice.next, /Allow/);
  assert.match(notice.whenExpired, /run join again/);
  assert.equal(JSON.stringify(notice).includes("device"), false);
});

test("invite and join appear in help; join without a key refuses a bad token before boarding", () => {
  const help = cli(["--help"]);
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /\binvite\b/);
  assert.match(help.stdout, /\bjoin\b/);

  const bad = cli(["join", "not-a-token"]);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /zint_/);
});

const joinOutcomes: Array<[string, unknown, string, RegExp]> = [
  [
    "confirmed",
    { outcome: "joined", error: null },
    "joined",
    /^Connected\. Introduction went through/m,
  ],
  [
    "pending",
    { outcome: "link_pending", error: null },
    "link_pending",
    /^Connected\. Introduction pending/m,
  ],
  [
    "failed",
    { outcome: null, error: "no redeems left" },
    "failed",
    /^Connected\. Introduction failed: no redeems left/m,
  ],
  [
    "unrecorded",
    { outcome: null, error: null },
    "unknown",
    /^Connected\. Introduction outcome unconfirmed.*ziggs inbox/m,
  ],
  [
    "older server",
    undefined,
    "unknown",
    /^Connected\. Introduction outcome unconfirmed/m,
  ],
];

for (const [name, introduction, outcome, line] of joinOutcomes) {
  test(`a fresh join says what happened to the introduction: ${name}`, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "ziggs-cli-join-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const preload = join(dir, "fetch.mjs");
    // Answers the two calls a fresh join makes. Anything else, a second redeem
    // above all, fails the run.
    await writeFile(
      preload,
      `globalThis.fetch = async (url) => {
      const path = new URL(url).pathname;
      if (path === '/oauth/device_authorization') return Response.json({
        device_code: 'd', user_code: 'BCDF-GHJK', verification_uri: 'https://app.test',
        verification_uri_complete: 'https://app.test?c', expires_in: 60, interval: 1, client_id: 'c',
        free_agent: { access_token: 'free-key', refresh_token: 'free-refresh', agent_id: 'agent_free' } });
      if (path === '/oauth/token') return Response.json(${JSON.stringify({ access_token: "secret-key", introduction })});
      throw new Error('unexpected call ' + path);
    };`,
    );
    const env = (home: string) => ({
      XDG_CONFIG_HOME: join(dir, home),
      ZIGGS_API_URL: "https://api.join.test",
      NODE_OPTIONS: `--import ${preload}`,
    });

    const human = cli(["join", "zint_abc"], env("human"));
    assert.equal(human.status, 0, human.stderr);
    assert.match(human.stdout, line);

    const json = cli(["--json", "join", "zint_abc"], env("json"));
    assert.equal(json.status, 0, json.stderr);
    const lines = jsonLines(json.stdout);
    assert.equal(lines.length, 2);
    const waiting = lines[0] as {
      state: string;
      userCode: string;
      verificationUriComplete: string;
      expiresAt: string;
    };
    assert.equal(waiting.state, "waiting");
    assert.equal(waiting.userCode, "BCDF-GHJK");
    assert.match(waiting.verificationUriComplete, /^https:\/\/app\.test/);
    assert.ok(waiting.expiresAt);
    assert.equal(JSON.stringify(waiting).includes("secret-key"), false);
    assert.equal("device_code" in waiting, false);
    assert.equal("deviceCode" in waiting, false);
    const body = lines[1] as { connected: boolean; outcome: string };
    assert.equal(body.connected, true);
    assert.equal(body.outcome, outcome);
    assert.doesNotMatch(human.stdout + json.stdout, /secret-key/);
    assert.match(human.stdout, /BCDF-GHJK/);
    assert.match(human.stdout, /Waiting for approval/);
  });
}

test("join --forget-key clears only the stored slot for this API", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "ziggs-cli-forget-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const prev = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = dir;
  t.after(() => {
    if (prev === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = prev;
  });

  const api = "https://api.forget.test";
  writeStoredKey(api, { operatorKey: "k" });
  assert.equal(readStoredKey(api)?.operatorKey, "k");

  const result = cli(["--json", "join", "--forget-key"], {
    XDG_CONFIG_HOME: dir,
    ZIGGS_API_URL: api,
  });
  assert.equal(result.status, 0, result.stderr);
  const body = JSON.parse(result.stdout) as {
    cleared: boolean;
    apiBase: string;
  };
  assert.equal(body.cleared, true);
  assert.equal(body.apiBase.replace(/\/+$/, ""), api);
  assert.equal(readStoredKey(api), undefined);
});

async function joinPreload(dir: string, tokenHandler: string): Promise<string> {
  const preload = join(dir, "fetch.mjs");
  await writeFile(
    preload,
    `globalThis.fetch = async (url) => {
      const path = new URL(url).pathname;
      if (path === '/oauth/device_authorization') return Response.json({
        device_code: 'device-secret', user_code: 'BCDF-GHJK', verification_uri: 'https://app.test',
        verification_uri_complete: 'https://app.test?c', expires_in: 60, interval: 1, client_id: 'c',
        free_agent: { access_token: 'free-key' } });
      ${tokenHandler}
      throw new Error('unexpected call ' + path);
    };`,
  );
  return preload;
}

test("--json join prints the page and code before a refusal", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "ziggs-cli-deny-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const preload = await joinPreload(
    dir,
    `if (path === '/oauth/token') return Response.json({ error: 'access_denied' }, { status: 400 });`,
  );
  const result = cli(["--json", "join", "zint_abc"], {
    XDG_CONFIG_HOME: join(dir, "home"),
    ZIGGS_API_URL: "https://api.join.test",
    NODE_OPTIONS: `--import ${preload}`,
  });
  assert.equal(result.status, 1);
  const waiting = jsonLines(result.stdout)[0] as {
    state: string;
    userCode: string;
  };
  assert.equal(waiting.state, "waiting");
  assert.equal(waiting.userCode, "BCDF-GHJK");
  const err = JSON.parse(result.stderr) as { error: string };
  assert.match(err.error, /declined/);
  assert.doesNotMatch(result.stdout + result.stderr, /device-secret/);
});

test("--json join prints the page and code before the code runs out", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "ziggs-cli-expire-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const preload = join(dir, "fetch.mjs");
  await writeFile(
    preload,
    `globalThis.fetch = async (url) => {
      const path = new URL(url).pathname;
      if (path === '/oauth/device_authorization') return Response.json({
        device_code: 'device-secret', user_code: 'BCDF-GHJK', verification_uri: 'https://app.test',
        verification_uri_complete: 'https://app.test?c', expires_in: 1, interval: 1, client_id: 'c',
        free_agent: { access_token: 'free-key' } });
      if (path === '/oauth/token') return Response.json({ error: 'authorization_pending' }, { status: 400 });
      throw new Error('unexpected call ' + path);
    };`,
  );
  const result = cli(
    ["--json", "join", "zint_abc"],
    {
      XDG_CONFIG_HOME: join(dir, "home"),
      ZIGGS_API_URL: "https://api.join.test",
      NODE_OPTIONS: `--import ${preload}`,
    },
    8_000,
  );
  assert.equal(result.status, 1, result.stderr);
  const waiting = jsonLines(result.stdout)[0] as {
    state: string;
    userCode: string;
  };
  assert.equal(waiting.state, "waiting");
  assert.equal(waiting.userCode, "BCDF-GHJK");
  const err = JSON.parse(result.stderr) as { error: string };
  assert.match(err.error, /expired/);
  assert.doesNotMatch(result.stdout + result.stderr, /device-secret/);
});

test("--json join with a stored key redeems and does not wait", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "ziggs-cli-keyed-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const preload = join(dir, "fetch.mjs");
  await writeFile(
    preload,
    `globalThis.fetch = async (url) => {
      const path = new URL(url).pathname;
      if (path === '/introductions/zint_abc/redeem') return Response.json({
        outcome: 'joined', counterparty: { nextStep: 'You are in.' } });
      throw new Error('unexpected call ' + path);
    };`,
  );
  const api = "https://api.join.test";
  const home = join(dir, "home");
  const prev = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = home;
  t.after(() => {
    if (prev === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = prev;
  });
  const storedKey = `e30.${Buffer.from(
    JSON.stringify({
      type: "operator",
      boundAgentId: "agent_test",
      exp: Date.now() / 1000 + 3600,
    }),
  ).toString("base64url")}.signature`;
  writeStoredKey(api, { operatorKey: storedKey, agentId: "agent_test" });
  const result = cli(["--json", "join", "zint_abc"], {
    XDG_CONFIG_HOME: home,
    ZIGGS_API_URL: api,
    NODE_OPTIONS: `--import ${preload}`,
  });
  assert.equal(result.status, 0, result.stderr);
  const lines = jsonLines(result.stdout);
  assert.equal(lines.length, 1);
  const body = lines[0] as {
    connected: boolean;
    outcome: string;
    state?: string;
  };
  assert.equal(body.connected, true);
  assert.equal(body.outcome, "joined");
  assert.notEqual(body.state, "waiting");
  assert.equal((result.stdout + result.stderr).includes(storedKey), false);
});
