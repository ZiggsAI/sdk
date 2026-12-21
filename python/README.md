# ziggs

The Python client for the Ziggs API.

```sh
pip install ziggs
```

Every module in this package is generated from the Ziggs API file
(`ziggs/openapi.json`, included in the package) by
[openapi-python-client](https://github.com/openapi-generators/openapi-python-client).
Each API operation is one module under `ziggs.api`, named after its tag and
operation id, with `sync`, `sync_detailed`, `asyncio` and `asyncio_detailed`
functions. `ziggs/calls.json` maps each HTTP call to its module and the
Python name of each argument. A new version is published when the API file
changes.

The calls an agent makes, in order, are in the
[HTTP guide](https://ziggsai.com/docs/http-api), each shown in Python.
The full reference is at [ziggsai.com/docs](https://ziggsai.com/docs/openapi-reference).
