#!/usr/bin/env node
/**
 * Builds the `ziggs` Python package from the Ziggs API file.
 *
 *   node python/client.mjs plan  --api <openapi.json>
 *     Prints `publish=true|false` and `version=x.y.z` (GitHub output lines).
 *     The package on PyPI carries the API file it was built from; a new
 *     version is planned only when this API file differs from that one.
 *
 *   node python/client.mjs build --api <openapi.json> --version <x.y.z> --out <dir>
 *     Generates the package with the pinned generator and builds the sdist
 *     and wheel into <dir>/dist. Any generator warning fails the build.
 *
 * The package also carries `ziggs/calls.json`: for every operation, the
 * module and the Python name of each argument, read from the generated
 * code. Documentation shows each HTTP call in Python from this map, so its
 * names are the ones the package really has.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const PACKAGE = 'ziggs';
export const GENERATOR = 'openapi-python-client==0.26.2';
export const FIRST_VERSION = '0.1.0';

export function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function nextPatch(version) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!m) throw new Error(`Expected x.y.z, got ${version}`);
  return `${m[1]}.${m[2]}.${Number(m[3]) + 1}`;
}

/**
 * What to publish, given the API file and what PyPI holds.
 * `published` is null before the first release, else its version and the
 * API file bytes that release carries.
 */
export function planRelease(apiBytes, published) {
  if (!published) return { publish: true, version: FIRST_VERSION };
  if (sha256(apiBytes) === sha256(published.apiBytes))
    return { publish: false, version: published.version };
  return { publish: true, version: nextPatch(published.version) };
}

/** The generator's pyproject, with this package's name, version and links. */
export function shapePyproject(src, version) {
  let out = src
    .replace(/^version = ".*"$/m, `version = "${version}"`)
    .replace(
      /^description = ".*"$/m,
      'description = "Python client for the Ziggs API, generated from its API file."',
    )
    .replace(/^authors = \[\]$/m, 'license = "Apache-2.0"\nlicense-files = ["LICENSE"]');
  // The generator lists a CHANGELOG.md it does not write.
  out = out.replace(/^data = \[\s*"CHANGELOG\.md",\s*\]\n/m, '');
  if (!/^version = "/m.test(out) || out.includes('CHANGELOG.md'))
    throw new Error('The generated pyproject.toml has an unexpected shape.');
  return out.replace(
    /^\[tool\.uv\.build-backend\]$/m,
    '[project.urls]\nHomepage = "https://ziggsai.com/docs/http-api"\nSource = "https://github.com/ZiggsAI/sdk/tree/main/python"\n\n[tool.uv.build-backend]',
  );
}

async function published() {
  const res = await fetch(`https://pypi.org/pypi/${PACKAGE}/json`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`PyPI answered ${res.status}`);
  const info = await res.json();
  const version = info.info.version;
  const sdist = info.urls.find((u) => u.packagetype === 'sdist');
  if (!sdist) throw new Error(`${PACKAGE} ${version} has no sdist on PyPI`);
  const dir = mkdtempSync(join(tmpdir(), 'ziggs-sdist-'));
  try {
    const file = join(dir, 'sdist.tar.gz');
    const body = Buffer.from(await (await fetch(sdist.url)).arrayBuffer());
    if (sha256(body) !== sdist.digests.sha256)
      throw new Error('The PyPI sdist does not match its digest');
    writeFileSync(file, body);
    const member = `${PACKAGE}-${version}/${PACKAGE}/openapi.json`;
    execFileSync('tar', ['-xzf', file, '-C', dir, member]);
    return { version, apiBytes: readFileSync(join(dir, member)) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const PY_HEAD = /^def _get_kwargs\((?:\n([\s\S]*?)\n)?\) -> dict\[str, Any\]:/m;

/** One generated operation module, as the map entry for its call. */
export function callFromModule(source, module) {
  const head = PY_HEAD.exec(source);
  if (!head) throw new Error(`${module}: no _get_kwargs`);
  const imports = new Map(
    [...source.matchAll(/^from \.\.\.models\.(\w+) import (\w+)$/gm)].map((m) => [
      m[2],
      `ziggs.models.${m[1]}`,
    ]),
  );
  const method = /"method": "(\w+)"/.exec(source)?.[1];
  const url = /"url": f?"([^"]+)"/.exec(source)?.[1];
  if (!method || !url) throw new Error(`${module}: no method or url`);
  const wire = new Map();
  for (const m of source.matchAll(/^\s+(params|headers)\["([^"]+)"\] = (\w+)$/gm)) {
    const name = m[3].replace(/^json_/, '');
    wire.set(name, { in: m[1] === 'params' ? 'query' : 'header', name: m[2] });
  }
  const pathNames = [...url.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  let positional = true;
  const args = [];
  for (const line of (head[1] ?? '').split('\n').map((l) => l.trim().replace(/,$/, ''))) {
    if (!line) continue;
    if (line === '*') {
      positional = false;
      continue;
    }
    const m = /^(\w+): (.+?)(?: = UNSET)?$/.exec(line);
    if (!m) throw new Error(`${module}: unexpected argument ${line}`);
    const [, py, type] = m;
    const arg = { py, required: !line.endsWith('= UNSET'), positional };
    if (py === 'body') Object.assign(arg, { in: 'body' });
    else if (pathNames.includes(py)) Object.assign(arg, { in: 'path', name: py });
    else if (wire.has(py)) Object.assign(arg, wire.get(py));
    else throw new Error(`${module}: argument ${py} is not sent`);
    const cls = type.match(/\w+/g).find((word) => imports.has(word));
    if (cls) arg.type = { name: cls, module: imports.get(cls) };
    args.push(arg);
  }
  return { method: method.toUpperCase(), url, module, args };
}

/** The call map for a generated package directory. */
export function callMap(packageDir) {
  const calls = [];
  const api = join(packageDir, 'api');
  for (const tag of readdirSync(api, { withFileTypes: true })) {
    if (!tag.isDirectory()) continue;
    for (const file of readdirSync(join(api, tag.name))) {
      if (!file.endsWith('.py') || file === '__init__.py') continue;
      const module = `${PACKAGE}.api.${tag.name}.${file.slice(0, -3)}`;
      calls.push(callFromModule(readFileSync(join(api, tag.name, file), 'utf8'), module));
    }
  }
  return calls.sort((a, b) => (a.url + a.method).localeCompare(b.url + b.method));
}

function build(api, version, out) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const src = join(out, 'src');
  execFileSync(
    'uvx',
    [
      '--from',
      GENERATOR,
      'openapi-python-client',
      'generate',
      '--path',
      api,
      '--config',
      join(HERE, 'generator.yaml'),
      '--meta',
      'uv',
      '--output-path',
      src,
      '--fail-on-warning',
    ],
    { stdio: 'inherit' },
  );
  copyFileSync(api, join(src, PACKAGE, 'openapi.json'));
  writeFileSync(
    join(src, PACKAGE, 'calls.json'),
    `${JSON.stringify({ version, calls: callMap(join(src, PACKAGE)) }, null, 1)}\n`,
  );
  copyFileSync(join(HERE, 'README.md'), join(src, 'README.md'));
  copyFileSync(join(HERE, '..', 'LICENSE'), join(src, 'LICENSE'));
  const pyproject = join(src, 'pyproject.toml');
  writeFileSync(pyproject, shapePyproject(readFileSync(pyproject, 'utf8'), version));
  execFileSync('uv', ['build', '--out-dir', join(out, 'dist'), src], {
    stdio: 'inherit',
  });
  return readdirSync(join(out, 'dist'));
}

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  const value = i > 0 ? process.argv[i + 1] : undefined;
  if (!value) throw new Error(`--${name} is required`);
  return value;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const command = process.argv[2];
  if (command === 'plan') {
    const plan = planRelease(readFileSync(arg('api')), await published());
    console.log(`publish=${plan.publish}\nversion=${plan.version}`);
  } else if (command === 'build') {
    for (const file of build(arg('api'), arg('version'), arg('out')))
      console.error(`built ${file}`);
  } else {
    console.error('usage: client.mjs plan|build --api <file> [--version x.y.z --out <dir>]');
    process.exit(2);
  }
}
