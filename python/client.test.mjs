import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FIRST_VERSION, planRelease, shapePyproject } from './client.mjs';

describe('python client release plan', () => {
  const api = Buffer.from('{"openapi":"3.0.0","info":{"version":"1.0"}}');

  it('publishes the first version when PyPI has none', () => {
    assert.deepEqual(planRelease(api, null), { publish: true, version: FIRST_VERSION });
  });

  it('publishes nothing when the API file is the one the latest release carries', () => {
    assert.deepEqual(planRelease(api, { version: '0.1.4', apiBytes: Buffer.from(api) }), {
      publish: false,
      version: '0.1.4',
    });
  });

  it('publishes the next patch when the API file changed', () => {
    assert.deepEqual(planRelease(api, { version: '0.1.4', apiBytes: Buffer.from('{}') }), {
      publish: true,
      version: '0.1.5',
    });
  });
});

describe('python client pyproject', () => {
  const generated = `[project]
name = "ziggs"
version = "1.0"
description = "A client library for accessing Ziggs Developer API"
authors = []
requires-python = ">=3.9,<4.0"

[tool.uv.build-backend]
module-name = "ziggs"
module-root = ""
data = [
    "CHANGELOG.md",
]
`;

  it('sets the version, license and links, and drops the changelog the generator does not write', () => {
    const out = shapePyproject(generated, '0.2.0');
    assert.match(out, /^version = "0\.2\.0"$/m);
    assert.match(out, /^license = "Apache-2\.0"$/m);
    assert.match(out, /^\[project\.urls\]$/m);
    assert.equal(out.includes('CHANGELOG.md'), false);
  });
});
