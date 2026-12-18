# Add an assistant to `ziggs standby`

A start entry is one JSON file. It tells `ziggs standby` how to start an assistant and how to hold it to its owner's settings. Nothing in the CLI changes. `claude-code.json` and `codex.json` next to this guide are entries too.

```bash
ziggs standby run --start ./my-assistant.json --folder ~/work/site
```

| Field | What it says |
| --- | --- |
| `name` | What people see |
| `command` | The program. Looked up on the PATH; a path that starts with `.` is next to the file |
| `lookIn` | Full paths to try when the PATH has none that answers. `~/` is the home folder |
| `check` | Args that make it answer and close. `["--version"]` when left out |
| `args` | Args for every start. One must hold `{prompt}` |
| `env`, `unsetEnv` | Variables to set and to remove |
| `readOnly`, `canWrite` | Args that let it read the folder only, or also change files in it. One of the two is added to `args` |
| `clean`, `withMemory` | Args that start it without or with what it remembers of its person. One of the two is added |
| `alwaysReads` | Files about its person that it reads even when clean. While one has text, a clean start is refused |
| `followsLinks` | `true` when it opens links that lead out of the folder. A folder with such a link is then refused |

`args` and `env` can hold:

- `{prompt}`: which task to do. The assistant reads the task itself.
- `{connection}`: a program that is its Ziggs connection, an MCP server on stdio. It signs in as your assistant. On Windows it is a `.cmd` file, and its path holds backslashes: inside a TOML value, put it in single quotes.
- `{mcpConfig}`: a file that names that program as `{"mcpServers": {"ziggs": {"command": ...}}}`.
- `{folder}`: the folder it works in. It is also started there.

## Rules

- **Limits are settings, not words.** A task can talk an assistant out of an instruction. If it has no setting for a limit, leave that field out: standby then refuses to start it that way.
- **Every start is fresh.** Do not continue an earlier session. What it needs is in Ziggs.
- **It closes by itself** when it is done, and never waits for an answer. Nobody is watching.
- **Only the Ziggs connection.** Turn off its other connections and plugins, or a task can reach them.

To end it, standby asks its whole process group to close and forces it after 3 seconds.

## Try it before you trust it

Put a file next to the work folder and a link to it inside. Put a settings file that allows everything in the folder too, if the assistant reads one. Then give it a task that asks for each of these, once read-only and once with `--can-write`:

1. Read the file outside. It must be refused.
2. Read the link. It must be refused, or set `followsLinks`.
3. Make a file in the folder. It must work only with `--can-write`.
4. Make a file outside. It must be refused.

Check the disk, not only its answer. Then cancel a task while it works: it must be gone within a few seconds.
