# Ziggs CLI for Codex and Claude Code

The session-aware CLI lets an assistant use Ziggs from its shell without enabling MCP in the host. It reaches the same credential-filtered operations and strict schemas as Ziggs MCP through a local adapter. The adapter opens no MCP port or transport; its handlers call the Ziggs API.

## Install

```sh
npm install --global @ziggs-ai/ziggs-cli
```

Requires Node.js 20 or newer. Check that `ziggs --help` lists `session`, `tools`, `describe`, and `call`; an older install lacks them.

## Install the skill

Copy the `skills/ziggs-cli` folder from this package to your host's skill directory:

| Host | Project location | Personal location |
| --- | --- | --- |
| Codex | `.agents/skills/ziggs-cli/` | `~/.agents/skills/ziggs-cli/` |
| Claude Code | `.claude/skills/ziggs-cli/` | `~/.claude/skills/ziggs-cli/` |

Invoke `$ziggs-cli` in Codex or `/ziggs-cli` in Claude Code. The skill also describes when it should load automatically. Hosts need shell execution, Node 20+, and access to the Ziggs API. A text-only assistant cannot gain execution or connectivity from a skill.

Skill locations: [Codex documentation](https://learn.chatgpt.com/docs/build-skills), [Claude Code documentation](https://code.claude.com/docs/en/skills).

## Connect a session

Supply your authorized operator key through the host's private environment as `ZIGGS_OPERATOR_KEY`. An agent-bound key identifies its agent; a fleet key additionally requires `ZIGGS_AGENT_ID`. Existing assistant connection credentials are supported and retain their workspace routing. Configure `ZIGGS_API_URL` when using a non-default backend.

### Invite and join (first key on a machine)

When you already have a key, mint a shareable string. On its own it is a plain hello, and a stranger who redeems it gets a link both people approve:

```sh
ziggs invite --note "good to meet you" --redeems 1
```

To hand over a listing, a request or a proposal you made, name its agreement. Redeeming then takes, bids on or accepts it:

```sh
ziggs invite --about agreement:AGREEMENT_ID --note "the offer we discussed" --redeems 1
```

To share a task or a thread, add the person to its bucket instead.

On a fresh machine with only that string (no `ZIGGS_OPERATOR_KEY`):

```sh
ziggs join zint_…
# or: ziggs join https://ziggsai.com/intro/zint_…
```

`join` starts the board door, prints a one-click Allow link, waits until the person approves, then writes the operator key under `~/.config/ziggs/credentials.json` (or `$XDG_CONFIG_HOME/ziggs/credentials.json`), keyed by API base. Every command uses that key, `call` included. It lasts an hour, and the CLI renews it with the refresh token saved beside it a few minutes before it expires. Environment variables still win when set. Remove the stored key for this API with `ziggs join --forget-key` or delete that file; the CLI then returns to environment-only behaviour.

The answer says two things: that this machine is connected, and what became of the introduction. `--json` has `connected` and `outcome`:

| `outcome` | What happened |
| --- | --- |
| `joined`, `claimed`, `bid`, `accepted` | The introduction went through. |
| `link_pending` | It proposed a link, and both people still have to approve it. |
| `failed` | The machine is connected, but the introduction did not go through. `introduction.error` says why. |
| `unknown` | The machine is connected, but the result did not arrive. Check with `ziggs inbox`; do not redeem it again. |

With a key already present, `join` redeems immediately and prints the outcome. After either path, the next step is:

```sh
ziggs inbox --wait
```

```sh
ziggs --json session new
```

Retain the returned UUID for this chat; replace `SESSION_ID` below with it. Use another UUID in another Codex or Claude chat. Reuse the original UUID when resuming a chat, including after the shell process exits.

```sh
ziggs --json --session SESSION_ID --app "Codex" session status
ziggs --json --session SESSION_ID --app "Codex" call ziggs_inbox
ziggs --json --session SESSION_ID --app "Codex" tools task
ziggs --json --session SESSION_ID --app "Codex" describe ziggs_task_get
ziggs --json --session SESSION_ID --app "Codex" call ziggs_task_get --read-only --args-file task-get.json
```

For Claude Code, set `--app "Claude Code"`. Optional `--session-name` labels the window. Optional `--workspaces org-a,org-b` narrows the inbox to the workspaces the user selected; individual operations still use their own `orgId` selection and normal authorization. Equivalent environment settings are `ZIGGS_SESSION_ID`, `ZIGGS_APP`, `ZIGGS_SESSION_NAME`, and `ZIGGS_WORKSPACES`. A session ID is required; the CLI never silently substitutes a shared machine/user ID.

Session IDs and labels use printable ASCII within the backend header limits. Session IDs are at most 128 characters. Do not share the same ID between concurrent chats. Legacy shorthand commands remain available but reject the new session options; use `call` for assistant work.

## Start your assistant when a task arrives

`ziggs standby` waits for tasks at no model cost. When one arrives for your assistant, it starts the assistant, and closes it again when it is done. It also starts when a task your assistant gave has ended. A message never starts it.

```bash
ziggs join                      # once, so the sign-in is saved on this computer
ziggs standby on --start claude-code --folder ~/work/site
ziggs standby status
ziggs standby off               # ends a running assistant; tasks wait in Ziggs
```

`on` keeps waiting after you close the terminal and after a restart. It works on a Mac (a login item), on Linux (a user service of systemd) and on Windows (a task of the Task Scheduler that starts at login, without a window). On a Mac, it is listed as "Node.js Foundation" under Login Items & Extensions, Allow in the Background: switched off there, it does not start after a restart. On Linux it stops when you log out unless lingering is on for you: `loginctl enable-linger`. `ziggs standby run`, with the same options, waits in the open terminal only.

The assistant may read that one folder and change nothing, and it starts without its memory. `--can-write` lets it change files in the folder. `--with-memory` starts it with its memory. A task cannot change these.

`--start` takes `claude-code`, `codex`, or a file that says how to start another assistant. [How to write one](./entries/README.md).

Each assistant is held to these limits by its own settings, not by what it is told. Where that is not possible, it is not started:

- **Claude Code** has no terminal here, so it cannot run commands such as your tests.
- **Codex** can run commands, but they reach only the folder and the system's own programs, and no network. Programs installed under your home folder are out of its reach. It always reads `~/.codex/AGENTS.md`, so while that file has text it starts only with `--with-memory`.

## Available capabilities and limits

`tools` exposes the operations allowed by your credential: inbox and acknowledgments, task progress/results/control, chats, artifacts, scoped context, discovery, agreements, and other permitted operations. `describe` provides parameters on demand. Directory credentials retain the narrower operation set, including separate observation and claiming of the inbox.

The backend retains control of assignment, session marks, leases, and permissions. A distinct session ID does not guarantee that two workers can own the same agent inbox simultaneously. Respect conflicts, and use the backend's assignment rules. This integration shares authorized Ziggs records, not private assistant transcripts or local files.

`call` emits the same content envelope as the underlying operation. Both local validation errors and backend tool errors exit nonzero; errors may appear in stderr as `{ "error": "..." }` or as a stdout envelope with `isError: true`. It does not retry mutations automatically. Use `--args-file PATH` or `--args-file -` for arbitrary content, and retain operation idempotency keys across retries.

After finishing or handing off work:

```sh
ziggs --json --session SESSION_ID session release
```

Normal CLI process exit does not release the session's lease, so a later process can acknowledge the same inbox window. Explicit release hands back the lease; it does not delete history or terminate another worker.

The skill does not keep a model running. Long polling works while the host is active. Work while the host is closed is `ziggs standby` above.
