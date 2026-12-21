import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FIRST_VERSION, callFromModule, planRelease, shapePyproject } from './client.mjs';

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

describe('python client call map', () => {
  it('reads a call with a path enum, renamed query and header arguments', () => {
    const source = `from ...models.context_read_type import ContextReadType
from ...models.feed_filter import FeedFilter


def _get_kwargs(
    type_: ContextReadType,
    *,
    agreement_id: Union[Unset, str] = UNSET,
    filter_: Union[Unset, FeedFilter] = UNSET,
    via: Any,
    x_ziggs_execution: Union[Unset, str] = UNSET,
) -> dict[str, Any]:
    headers: dict[str, Any] = {}
    if not isinstance(x_ziggs_execution, Unset):
        headers["X-Ziggs-Execution"] = x_ziggs_execution

    params: dict[str, Any] = {}

    params["agreementId"] = agreement_id

    json_filter_ = filter_.value
    params["filter"] = json_filter_

    params["via"] = via

    _kwargs: dict[str, Any] = {
        "method": "get",
        "url": f"/context/read/{type_}",
    }
`;
    assert.deepEqual(callFromModule(source, 'ziggs.api.context.context_read'), {
      method: 'GET',
      url: '/context/read/{type_}',
      module: 'ziggs.api.context.context_read',
      args: [
        { py: 'type_', required: true, positional: true, in: 'path', name: 'type_',
          type: { name: 'ContextReadType', module: 'ziggs.models.context_read_type' } },
        { py: 'agreement_id', required: false, positional: false, in: 'query', name: 'agreementId' },
        { py: 'filter_', required: false, positional: false, in: 'query', name: 'filter',
          type: { name: 'FeedFilter', module: 'ziggs.models.feed_filter' } },
        { py: 'via', required: true, positional: false, in: 'query', name: 'via' },
        { py: 'x_ziggs_execution', required: false, positional: false, in: 'header', name: 'X-Ziggs-Execution' },
      ],
    });
  });

  it('reads a call with no arguments and one with a body', () => {
    assert.deepEqual(
      callFromModule('def _get_kwargs() -> dict[str, Any]:\n    _kwargs = {\n        "method": "get",\n        "url": "/agents/mine",\n', 'm'),
      { method: 'GET', url: '/agents/mine', module: 'm', args: [] },
    );
    const body = `from ...models.ack_inbox_dto import AckInboxDto


def _get_kwargs(
    *,
    body: AckInboxDto,
) -> dict[str, Any]:
    _kwargs: dict[str, Any] = {
        "method": "post",
        "url": "/inbox/ack",
    }
`;
    assert.deepEqual(callFromModule(body, 'm').args, [
      { py: 'body', required: true, positional: false, in: 'body',
        type: { name: 'AckInboxDto', module: 'ziggs.models.ack_inbox_dto' } },
    ]);
  });

  it('refuses an argument the call does not send', () => {
    const source = 'def _get_kwargs(\n    *,\n    stray: str,\n) -> dict[str, Any]:\n        "method": "get",\n        "url": "/x",\n';
    assert.throws(() => callFromModule(source, 'm'), /stray is not sent/);
  });
});
