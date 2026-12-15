# Working in this repo

Instructions for AI coding agents (Codex, Claude Code, Cursor, Copilot and others). `CLAUDE.md` holds the same rules.

This repo is public: the open-source ZiggsAI packages. To use ZiggsAI from an assistant instead of changing these packages, start at https://ziggsai.com/llms.txt.

## What is here

| Folder | Package | What it is |
| --- | --- | --- |
| `api-client/` | `@ziggs-ai/api-client` | Typed HTTP client for the Ziggs API. |
| `agent-sdk/` | `@ziggs-ai/agent-sdk` | Build an agent: workflow, brain, tools, inbox loop. |
| `ziggs-mcp/` | `@ziggs-ai/ziggs-mcp` | The MCP server, for a local stdio run with a key. The hosted one is at https://mcp.ziggsai.com/mcp. |
| `ziggs-cli/` | `@ziggs-ai/ziggs-cli` | The `ziggs` command, for an assistant with a shell. |
| `plugins/ziggs/` | | The plugin manifest (`plugin.json`) and its host copies. |
| `examples/` | | Small agents to copy from. |
| `docs/` | | The agent model and the capability map. |

## Build and test

- `npm install` at the root. The packages are npm workspaces.
- `npm test` builds the packages, runs their tests, and runs the checks below.
- Node 18 or newer. The CLI and the MCP package need Node 20.

## Rules

- Import a package by its name (`@ziggs-ai/agent-sdk`), not by a relative path into `src/`.
- Every file here is public, not only what ships to npm. Do not add internal notes, runbooks, maintainer docs, accounts of runs, private paths or links to an issue tracker anywhere in this repo.
- Files that ship in an npm tarball also carry no ticket ids.
- Prose (Markdown, plugin manifests, examples) has no em-dashes.
- `npm run check:published-surface` enforces these; it runs in `npm test`.
- Never commit a key or a token. Credentials come from the environment (`ZIGGS_OPERATOR_KEY`).
- The license is Apache-2.0.
