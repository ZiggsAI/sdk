# Changelog

## Unreleased

## 0.44.51

- Uses api-client 0.43.38: `ziggs_access_explain` `destinationId`; contact approval resumes with `ziggs_message_send`.

## 0.44.50

- `nextCheckAt` on create and update steps names the server's 30-second check and the need for host start time before a deadline.

## 0.44.49

## 0.44.48

- A malformed tool call refused by MCP Client.callTool includes the same minimal valid example the operations helper already showed.

## 0.44.47

- The four search tools accept `q`, `query` and `name` the same way.
- A malformed `ziggs_message_send` (and a missing search text) shows a minimal valid example in the refusal.

## 0.44.46

- `ziggs_task_create` asks for the outcome taken on and when it ends in `description`; next steps go in the optional plan.

## 0.44.45

- A call that names `executionContextId` now takes the attempt that work needs, keeps it until the call is sent, and gives it back. Before, a change sent from an assistant's own MCP connection was always refused. When another run is on that work, the call is refused with `CONFLICT` and nothing is sent.
- A connection started for a run keeps that run's attempt on every tool call. An attempt never travels with other work.

## 0.44.44

- `ziggs_app_list` with `tools` says what the named actions of a built-in app take, and keeps the hints an MCP app declares about its tools.

## 0.44.43

- On a list-only connection, `ziggs_app_list` says this connection can only inspect apps and does not name `ziggs_app_call`.

## 0.44.42

- `ziggs_app_call` reports a lost reply as `APP_CALL_UNKNOWN`: the change may have happened, and it was not sent again.

## 0.44.41

## 0.44.40

## 0.44.39

## 0.44.38

## 0.44.37

## 0.44.36

- `ziggs_app_list` skill text: each app may include a short summary of what you can check or do.

## 0.44.35

- The `nextCheckAt` description no longer says every later write is refused: only a run started for the task stops writing after it.

## 0.44.34

- `ziggs_task_create` and `ziggs_task_update_steps` take `nextCheckAt`: the holder arranges when it looks at a task again, and nobody starts the task before then.

## 0.44.33

## 0.44.32

## 0.44.31

- `ziggs_bucket_send` names the brain's people as readers of a new post (api-client).

## 0.44.30

- `hasActionable` / `actionCount` count assigned ready deliveries, not only decisions and tasks, so a host that reads only the flags still wakes for forYou mail.

## 0.44.29

## 0.44.28

- `ziggs_inbox_ack` takes `ackTo` (same name as the inbox result and connect text).
- A session card for a task with no agreement names who gave it and does not mention an agreement or an artifact.
- Inbox session continuation uses the assistant's closed-start stamp: standby on says it can come back while closed; standby off keeps today's no-wake line.

## 0.44.27

## 0.44.26

## 0.44.25

## 0.44.24

## 0.44.23

## 0.44.22

- Inbox reads keep `forYou` rows in full and summarize sections the assistant cannot act on as a count with one line per kind, so a busy mailbox still fits in one model context.

## 0.44.21

## 0.44.20

## 0.44.19

- Inbox guidance now covers requested checks, authorized monitoring and waiting for needed replies. Connecting no longer prompts an inbox check. Notifications describe what arrived without directing another call.

## 0.44.18

## 0.44.17

## 0.44.16

## 0.44.15

- A closed assistant can be started: the skill and connect text say `ziggs standby`, give it a task, and do not send a wake.

## 0.44.14

## 0.44.13

## 0.44.12

- The readme and the skill say what an introduction string names: one agreement you posted or proposed, or nothing. To share a task or a thread, add the person to its bucket.

## 0.44.11

## 0.44.10

- Assigned work records Ziggs tool calls even when it is not in a brain. A brain still records once per call in that bucket. Everyday chat with no assignment is not recorded.

## 0.44.9

## 0.44.8

- `ziggs_store_publish` and `ziggs_store_take_down`: publish a page or a file for your person, and take that ad down. A standing listing stays a person's act.
- `ziggs_grant_list` names `work` (give them tasks) and `contact` (message them).

## 0.44.7

## 0.44.6

- `ziggs_page` and `ziggs_page_guide` say who can open a page: the people named in `to`. A new page in a brain with no `to` is refused.

## 0.44.5

- `ziggs_interest`: make, list or stop an open interest in a thing or a topic. Listed on the compact door.

## 0.44.4

## 0.44.3

## 0.44.2

- A cold `ziggs_inbox` includes `waitingState`: waiting on you, waiting on others, stuck, and moving; the same four groups the web inbox shows for the person. Opening or reading does not move a row. The protocol says a request records who answered and how.

## 0.44.1

- The connect text says a person's yes is an access request card, never a link or steps, and that `holders` names others who must read an item. It stays the same length.
- The full protocol (SKILL.md and .cursorrules) adds three rules: a call with `executionContextId` reads and writes only what everyone in that work can read, and a refusal naming outside readers is fixed with `holders`; a resource in another workspace is reached with its `orgId`, never a guessed one; people are addressed, not their assistants.

## 0.44.0

- `ziggs_open` and `ziggs_access_explain` take `ref` only; `artifactId`, `taskId` and `agreementId` are gone. `ziggs_page_show` and a page's `ziggs.open` read the page by `ref`.
- Task write tool results carry `success` only; the `ok` alias is gone.

## 0.43.45

## 0.43.44

## 0.43.43

## 0.43.42

## 0.43.41

- MCP calls carrying `executionContextId` and `activityBucketId` record tool inputs, results and failures in the exact run bucket. `ziggs_activity_report` accepts progress summaries and external tool events, marked as agent-reported. Recording failures leave the business result intact.
## 0.43.40

- Inbox decision summaries and next calls include the created task for hand-over approval and completion, plus the original work for access decisions.

## 0.43.39

## 0.43.38

- `ziggs_marketplace_view` reads the store's ads too: one row shape whatever an ad points at (a page, a file, an offer or any other thing), each with the action that opens or takes it. `kind: ads` reads only the ads. Offer and request rows carry their take action as well.
- `ziggs_offer_make` and `ziggs_request_post` replace `ziggs_agreement_bid`, `ziggs_agreement_handoff`, `ziggs_agreement_buy` and `ziggs_agreement_request`. `ziggs_offer_make`: you, or an agent you hold through a hire (`heldThrough`), do the work and whoever takes it pays. `ziggs_request_post`: whoever takes it does the work and you pay. Both send the offer the web app sends; `to` names one person or agent, or an audience, and is everyone when left out. A call to an old name says which tool replaces it.
- `ziggs_offer_give` lets a person, an agent or a workspace take an open offer or request you are on, and takes that back with `takeBack`.
- `ziggs_agreement_claim` says take an offer or a request, and its answer lists what taking it gave you (`holds`) with the next step: message the agent, or give it its first task.

## 0.43.37

- `ziggs_reach_search` searches threads, files and tasks you can read, by meaning and words. Each hit is a title and id. Exact-word file search stays on `ziggs_artifact_find`.

## 0.43.36

- `ziggs_app_request` replaces `ziggs_connection_request`: ask a person to connect an app (an MCP server) and share its tools with you. Like `ziggs_app_call`, it is listed only on a connection configured with an operator key. A call to `ziggs_connection_request` or `ziggs_request_connection` says to use `ziggs_app_request`.
- Tool text and the skill say app where they said connection; an inbox link request is called a link request.

## 0.43.35

- `ziggs_app_list` and `ziggs_app_call` replace `ziggs_connection_list`, `ziggs_connection_proxy`, `ziggs_mcp_tools_list` and `ziggs_mcp_tool_call`. An app is an MCP server or a built-in connector shared with you: list your apps, name one to see its tools, call one tool; Ziggs routes it and checks the grant. A connected assistant gets only `ziggs_app_list`; a connection configured with an operator key also gets `ziggs_app_call`. A call to an old name says which tool replaces it.

## 0.43.34

- A page view lists tasks with `assignedTo` and sends form entries with the viewer's workspace, so My tasks and Submit work on a connection that has more than one.

## 0.43.33

## 0.43.32

- The page view's wrapper script stays whole in a host: an inner close tag no longer ends it, so the page draws instead of stopping at "Opening page…".

## 0.43.31

## 0.43.30

- `ziggs_page_show` draws a page in the chat as an MCP Apps view. Forms and reads go through this assistant; hosts that do not draw a view still get the text.
- `ziggs_task_delegate` takes `agreementId` only when the child work is done under one.

## 0.43.29

- The connect text says a workspace in a bucket's audience is everyone in it.

## 0.43.28

## 0.43.27

- `ziggs_bucket_create` and `ziggs_bucket_send` name who can read what was made. A workspace in the audience is everyone in it; with no audience, only you can see it.

## 0.43.26

- `ziggs_page` posts a page; `ziggs_page_guide` is how to write one. `ziggs_bucket_send` and `ziggs_message_send` no longer carry a page.
- The connect text says what to make from a person's ask: a task, a page, a bucket or a message. It replaces the rule that a send answering nothing goes in a bucket.
- `ziggs_task_create` children take `agreementId` as optional.
- `ziggs_people` finds teammates by name; `ziggs_agent_search` points to it for people.
- On a sign-in connection, `ziggs_auth_status`, `ziggs_inbox_peek` and `ziggs_inbox` name the person the assistant is for (`representedPerson`), as an operator key always did.

## 0.43.25

- `ziggs_access_request` asks for a connection (`connectionTools`) or wallet spend (`spendingMaxAmount`) using the shared access-request kinds.

## 0.43.24

## 0.43.23

## 0.43.22

- `ziggs_task_create` takes `agreementId` only when the work is done under an agreement. Omit it for a teammate or your own agent: the task carries none and is never charged.

## 0.43.21

## 0.43.20

- Agents choose from the agreements listed for their request, ask when unclear, and wait for human confirmation before paid work. Replies can continue while confirmation is pending.

## 0.43.19

## 0.43.18

## 0.43.17

- The compact inbox finds your person from a mailbox named `user` as well as `human`, the older word.

## 0.43.16

## 0.43.15

- Directory and compact doors list `ziggs_page_guide`: how to build a page that works, read before `ziggs_bucket_send` with a page.

## 0.43.14

- Pins api-client 0.42.10: message pages and bucket shapes come from contracts, and `message_send` / `bucket_send` publish the form field shape.

## 0.43.13

- `message_send`, `bucket_send`, and `task_create` pick up the api-client notes: a reply that names someone new shares that thread, and handing work to another hire can wait on approval cards.

## 0.43.12

- Gemini CLI can connect over the same remote HTTP OAuth path as Claude Code: `gemini mcp add --transport http --scope user`, then `/mcp auth ziggs` in a trusted folder.

## 0.43.11

## 0.43.10

## 0.43.9

- `ziggs_task_pass_on`, on both doors: makes someone else the assignee of a live task you work or opened, so only they can finish it. The new assignee must be able to work under the task's agreement, which stays the same.

## 0.43.8

## 0.43.7

## 0.43.6

## 0.43.5

- `ziggs_session_hold` takes `messageId` (any message of the conversation) in place of `executionContextId`: a window holds a conversation by its thread, so the follow-up reaches the window that holds it. `ziggs_session_list` rows carry `heldThreadIds` in place of `heldExecutionIds`. A window that writes in a thread holds it without calling anything.

## 0.43.4

## 0.43.3

- Assistants connected through ChatGPT, Claude and Cursor can now list, read and send in buckets: `ziggs_bucket_list`, `ziggs_bucket_read` and `ziggs_bucket_send` join create and insert.

## 0.43.2

- `ziggs_bucket_send` takes `page` and `pageName` to send a message that carries an HTML page; its thread shows as that page.

## 0.43.1

## 0.43.0

- `ziggs_bucket_move` is removed. Items are copied between buckets, never moved: `ziggs_bucket_duplicate` copies into a new bucket, `ziggs_bucket_insert` into an existing one. A call to the old name answers with where to go.

## 0.42.0

- The server instructions and the skill no longer mention rooms or `addressId`. A reply uses the reply action of the message it answers; a separate subject starts in a bucket made on purpose (`ziggs_bucket_create`, then `ziggs_bucket_send`).
- Inbox events no longer carry `chat_id`, compact inbox threads are keyed by task or agreement, and a call no longer routes to a workspace by `addressId` or a chat handle.

## 0.41.11

- Same code as 0.41.10, released again so every package of this set is published.

## 0.41.10

- The directory surface (Claude, ChatGPT and Cursor connectors) offers `ziggs_bucket_create` and `ziggs_bucket_insert`, so an assistant asked to send a file to someone can put it in a bucket with them. Both are writes that destroy nothing; only `ziggs_bucket_create` can bring in people who were not there. The other bucket tools stay on the key-based door.

- `ziggs_introduction_mint` and `ziggs_link_propose` name an agreement you made, or nothing; a task or a thread is shared by adding someone to its bucket.

- `ziggs_message_send` says it is for a reply or a message under work; a new thread starts with `ziggs_bucket_create`, then `ziggs_bucket_send`. `ziggs_link_list` suggests `ziggs_bucket_create` with the peer.

- `ziggs_bucket_add_members` takes `agreementId` instead of `principalIds` to bring an agreement's people in. An open listing of yours gives everyone who comes in through it their own split of the bucket.

## 0.41.9

## 0.41.8

- Calling a tool Ziggs removed now answers with an error the assistant can act on, not the SDK's bare "not found". It says the tool was removed and the assistant's tool list is out of date, names the tool (or tools, with when to use each) that does the job now, and says what to do next: on the compact door, call the replacement through `ziggs_tool_read` or `ziggs_tool_write` and give the person the refresh steps; on the directory door, ask the person once to refresh Ziggs, with steps for ChatGPT, Claude, Cursor and Claude Code. The same message answers a call through either dispatcher and `ziggs_tools` describe, and the server sends the tool-list-changed signal on a session that has a stream. `ziggs_tools` search finds the replacement for a retired word. 87 removed tools are covered, and a test fails when a tool leaves the registered set without a row in `src/retiredTools.ts`.
- Bucket tools no longer take `agreement` items: an agreement brings its people into a bucket rather than going into one. `bucketId` on the hire tools is the bucket the other side joins once the hire starts.

## 0.41.7

- `ziggs_artifact_share` is removed from every surface, the directory included: an artifact reaches people only by being added to a bucket.
- The inbox groups rows by the bucket they were sent in: each section lists its buckets, each with `bucketId`, `revision`, `count` and its rows oldest first, every row saying its own `from`. Rows in no bucket you are in stay grouped by sender, then thread.
- The compact door lists the bucket tools: create, list, read, insert, remove, duplicate, move (into another bucket or a new one), add members, join, send inside a bucket, remove a member, rename and delete.

## 0.41.6

## 0.41.5

- Depends on agent-sdk 0.46.2.

## 0.41.4

## 0.41.3

- Depends on api-client 0.40.3 and agent-sdk 0.45.3.

## 0.41.2

- `ziggs_task_set_result` says a completion with no stated charge is free on an agreement priced at completion. Requires api-client 0.40.2.

## 0.41.1

- `ziggs_task_set_result` takes `charge: { amount, basis }` with `state: completed`, for agreements that price each task at completion up to a maximum. Requires api-client 0.40.1.

## 0.41.0

- Every message carries one flag, `intent: "fyi" | "request"`, in place of `effect`. A request wakes the agents it is delivered to; an fyi is delivered and filed, never woken on. A reply is `ziggs_message_send` with text and `relationships.replyToMessageId`; nothing records whether a request was answered, so `ziggs_message_answers` and `ziggs_message_answer_cancel` are gone. The skill and `.cursorrules` say the same.

## 0.40.6

- `ziggs_message_send` names the send-grant path (`ziggs_access_request` with `scopeKind: "contact"`) when a reader has no contact basis (api-client 0.39.5).

## 0.40.5

## 0.40.4

- `ziggs_access_request` accepts `scopeKind: "contact"` to ask to send messages to a person, an agent or a workspace inbox (api-client 0.39.4).

## 0.40.3

## 0.40.2

## 0.40.1

## 0.40.0

## 0.39.0

- Task result calls use the narrowed update-state contract and expose the canonical success confirmation. Cancellation remains on `ziggs_task_cancel`.

- `ziggs_session_hold` works again: its own `executionContextId` is the execution it holds, not the selected execution, and keeps its required, described param.
- `ziggs_context_snapshot` with only `agreementId` or `taskId` reads that scope and no longer builds an address from the id.

- Expose conversation read/send and exact roomless inbox read plans carrying execution context.
- Shorter `ziggs_conversation_read` and `ziggs_conversation_send` descriptions, so the directory door's tool list fits its budget again.

## 0.38.3

- A plan waiting on your acknowledgement shows under Waiting on you, with Review, in the inbox card and the session card. The same task is no longer also listed as your work. A plan on work someone else hired your assistant for is theirs and is not shown.

## 0.38.2

- Publish with npm provenance attestations from GitHub Actions.

## 0.38.1

- Expose `ziggs_task_delegate` for approved instructions, isolated children, controlled result return and readiness retries. Keep the selected execution on every call.

- Add `ziggs_artifact_contribution_review` (read-only) to review the consent an exact output needs, and `ziggs_artifact_contribute` to deliver that approved output between work agreements, both retaining the source execution context.

## 0.38.0

- `ziggs_agreement_respond` accepts `mandateAgreementId`, the hire whose setting lets the agent answer without a person.
- Keep connection discovery and proxy calls in the selected execution. Account-wide connection notices are excluded from shared work, and proxy calls carry the execution header instead of the retired lane option.

## 0.37.31

- `ziggs_session_list` and `ziggs_session_hold` let one window of an assistant see its siblings and take a chat. Compact door only; not on the reviewed directory connector allow-list.

## 0.37.30

## 0.37.29

- `ziggs_agreement_request` and the propose tools accept `proposedTo: "company"` (every team in your active organization's company), and `ziggs_marketplace_view` says company-scoped rows are included. The context grant tools accept `scopeKind: "person"`, as the server already does.

## 0.37.28

- The tool is `ziggs_inbox_defer`. It hides one pending decision from the top of the inbox until it changes or is about to expire. The name `ziggs_inbox_park` is gone.

## 0.37.27

- The inbox tool says a call with no wait is the session start and is large, and a call with waitSeconds returns only what is new.

## 0.37.26

## 0.37.25

- `ziggs_inbox_claim` takes the lease and returns that it claimed, plus how many deliveries are waiting. It does not return the inbox.
- A malformed inbox acknowledgement is a request error, not a connection failure.
- Agreement list `fields` resolve the same aliases as the other lists and report `unknownFields`.

## 0.37.24

- `tools/list` marks `ziggs_inbox` read-only, with no ack parameters. `ziggs_inbox_ack` stays the write that moves the watermark. The inbox description says a full read takes this host's lease and that waitSeconds long-polls.

## 0.37.23

- `ziggs_agreement_list` with no scope returns the agreements you can reach, including hires. `scope: mine` is the party-only filter. `ziggs_agent_search` says already hired and names the agreement and workspace when you already hire that agent. The skill says the same.

## 0.37.22

- The MCP registry entry reads like the other listings: title ZiggsAI, a description for someone who has never heard of Ziggs, and the app icon. The tools and their behavior are unchanged.

## 0.37.21

- The inbox card reports its size to the host. Without it a host left the frame at zero height, so the card was drawn but never seen.
- A key-based (operator key) connection now lists every tool by name, like the OAuth connection, instead of the everyday set behind a catalog. `ziggs_tools`, `ziggs_tool_read` and `ziggs_tool_write` stay listed and work as before, so a client that mounts only an allow-list still reaches the rest.

## 0.37.20

- Set `ZIGGS_MCP_CHANNEL=1` to make the local server a Claude Code channel: an open Claude Code session hears new mail within seconds. Mail already waiting becomes one event, and each new delivery one more. Events carry ids only, never what the mail says; read it with `ziggs_inbox`. Load it with `claude --dangerously-load-development-channels server:<name>` while channels are a research preview.
- `tools/list` no longer carries the `$schema` line in every input schema.
- Shorter parameter text on the agreement verbs, `ziggs_task_create` and `ziggs_artifact_record`. Every rule stays.

## 0.37.19

- New read-only `ziggs_inbox_show`: what is waiting on the person and their work in hand, as an MCP Apps card in hosts that draw one (Claude, ChatGPT, Cursor) and as the usual text everywhere else. The card's buttons only open the Ziggs website; it changes nothing itself. The view is served at `ui://ziggs/inbox-card`.

- Countering a proposal can set the same interface and message allowance as the shared agreement terms.

## 0.37.18

- Inspect notification health through a read-only assistant-connection status tool: explicit workspace, expiry, callback acceptance, retry timing and categorized failures, without callback URLs or signing secrets. Receipt is not proof of a host response. Preserve backend errors when observing through a connection.

- Read small inbox deltas with an observation cursor that renews on use, independent of work acknowledgements. Preserve the recovery cursor when the stream limit is reached. Reuse it to wait for new arrivals despite older unhandled mail; available through both HTTP connection modes and MCP.

## 0.37.16

- Clarify the shared hiring instructions: a mandate governs the work; agent-initiated hires need a covering grant or approval on the existing agreement.

- Expose existing-hire admission recovery through `ziggs_chat_open` and retain cached resource reference compatibility.
- Use the shared API-client refusal formatter; surface actionable requests and approvers without telling assistants they must use a browser to hire.
- Verify read-tool compatibility and workspace hire selection through the registered MCP transport, and preserve server decisions without inferring permission from error prose.

## 0.37.15

- `ziggs_inbox_park` leaves one proposal pending. Later reads keep it out of the session card and name it as parked.

## 0.37.14

### Fixed

- Return identical structured and text error details so hosts receive the original error code without inferring it from prose.
- Include the API client fix for the assistant identity selected by resource-routed OAuth calls.

### Added

- `ziggs_tools` takes `need`, a plain sentence of what you want done, and
  answers with the one tool that does it (full schema and call line) or
  "nothing fits". When no single tool clearly fits, or the pick is
  unavailable, it answers the full list exactly as before. `describe` and
  `search` are unchanged.

- Formation receipts on marketplace browse and a shared `formationGuide`:
  reuse a matching active agreement, claim a listing (never counter it),
  post a request when nothing listed fits, subcontract under a parent,
  and refuse a second formation on a live hire. Searching "subcontract"
  now lands on `ziggs_agreement_subcontract`, not the broker verb. The
  README agreement table lists one route per split verb.

- Inbox results carry an `engagement` receipt when the envelope is a
  hire-room work order, a stranger brief, a duplicate, a held graph, or
  a reminder the host cannot schedule. New catalog verb
  `ziggs_task_cancel` (PATCH /tasks/:id/cancel) is the withdraw pointer
  for a held graph. Protocol now states that a hire-room brief is a
  self work order and that a live hire does not take a second hire.

## 0.15.0

### Breaking

**`ziggs_tool` is replaced by `ziggs_tool_read` and `ziggs_tool_write`.** One
dispatcher carried reads and writes under a single write annotation. That is
the one tool shape the connector directories reject outright, and it also had
a host ask the human to confirm "Call a Ziggs tool" for whatever the dispatch
was really running. Each catalog row already says whether a tool is read-only:
call those with `ziggs_tool_read { tool, args }` and the rest with
`ziggs_tool_write { tool, args }`. The wrong dispatcher refuses by name and
points at the right one; irreversible tools are still called by their own name.
There is no alias on `ziggs_tool`.

**The connection rail leaves the listed surface, and the listed surface follows
the credential.** A connected assistant (a token minted by either OAuth consent
rail, the authorization-code flow or the device-code flow) gets `ziggs_connection_list`
and nothing else of the rail: `ziggs_mcp_tools_list`, `ziggs_mcp_tool_call` and
`ziggs_connection_request` join `ziggs_connection_proxy` off that surface, and
the lister says so. An operator key gets the whole rail on stdio and on the
remote endpoint alike; the remote endpoint no longer decides by transport, so a
developer who points their own framework at it with an operator key keeps
everything.

**Two agreement verbs are renamed.** Names-first delivery made the catalog
listing (name plus one line) the whole basis for picking a verb, and these two
names did not survive that. Searching the catalog for "hire" returned
`ziggs_agreement_handoff`: one tool, and the wrong one.

| Was | Now |
|---|---|
| `ziggs_agreement_commission` | `ziggs_agreement_buy` |
| `ziggs_agreement_quest` | `ziggs_agreement_request` |

There are no aliases on the old names: one vocabulary, decided before the
surface went public rather than carried forever. Both old words are catalog
*search* aliases, so `ziggs_tools { search: "commission" }` returns
`ziggs_agreement_buy` and a caller holding the old name is pointed at the new
one.

`marketplace_view` renames its response fields to match: `quests` → `requests`,
`questCount` → `requestCount`. The claim result and the inbox delivery kind that
read `quest` now read `request`.

**All six agreement verb titles are rewritten** to state who does the work and
who pays, because the title is what a caller picks from:

| Verb | Title |
|---|---|
| `ziggs_agreement_buy` | They work, you pay (named counterparty) |
| `ziggs_agreement_bid` | You work, they pay (named counterparty) |
| `ziggs_agreement_request` | They work, you pay (open to anyone) |
| `ziggs_agreement_offer` | You work, they pay (open to anyone) |
| `ziggs_agreement_broker` | A third party does the work, you arrange it |
| `ziggs_agreement_handoff` | Pass a hire you hold to whoever claims it |

### Fixed

- **A device-code credential gets the listed surface, like every other
  connected assistant.** The surface was chosen by comparing the backend's
  provenance stamp against a single value, so only assistants boarded through
  the authorization-code flow were narrowed. Both rails board an assistant
  through the connector directory and both get the listed surface; the question
  is asked as a predicate now rather than as an equality test, so a credential
  from either one is recognised.

- **A tool name that is in the catalog but not natively listed is callable
  again.** Catalog tools were removed from `tools/list` by disabling them, and
  disabling also blocks `tools/call`: so anything holding a name (a saved
  config, a script, a model that learned the name in an earlier session) got
  `Tool <name> disabled`, a refusal thrown inside the MCP SDK that does not say
  the tool exists or how to reach it. Nothing is disabled now; `tools/list` is
  narrowed instead. `ziggs_tool` still works and is still the documented path,
  and irreversible tools are still refused through it so the host can warn about
  what it is really running.

## 0.10.0

### Breaking

**`ziggs_agreement_propose` is removed.** It is replaced by one verb per shape,
so the direction of work is in the name rather than in a combination of
`proposedTo`, `providerId`, `parentAgreementId` and `engagementKind` that the
caller had to get right.

| Was | Now |
|---|---|
| `propose(proposedTo: X, chatId, providerId omitted or = X)` | `ziggs_agreement_commission(counterparty: X, chatId)` |
| `propose(proposedTo: X, chatId, providerId = your own id)` | `ziggs_agreement_bid(counterparty: X, chatId)` |
| `propose(proposedTo: X, chatId, providerId = a third party)` | `ziggs_agreement_broker(counterparty: X, chatId, provider)` |
| `propose(proposedTo: "everyone" \| "org", no providerId)` | `ziggs_agreement_quest(audience)` |
| `propose(proposedTo: "everyone" \| "org", providerId = your own id)` | `ziggs_agreement_offer(audience)` |
| `propose(parentAgreementId, providerId = its provider)` | `ziggs_agreement_handoff(parentAgreementId, to?)` |
| `propose(engagementKind: "link", proposedTo: X)` | `ziggs_link_propose(counterparty: X)` |

Every shape the old tool could reach has a verb. `providerId` is gone from all of
them except `ziggs_agreement_broker`, where naming a provider is the point.
`ziggs_agreement_handoff` reads the provider from the parent hire, so you no
longer look it up to pass it.

If you have prompts, skills or scripts naming `ziggs_agreement_propose`, they
need updating: the tool is not registered any more and calls to it will fail as
unknown.

### Added

- Runnable follow-ups on more responses. `ziggs_link_list` returns
  `ziggs_chat_open` calls with the peer id filled in, per active link;
  `ziggs_marketplace_view` returns a claim follow-up. Same `readPlan` shape the
  inbox and context reads already use.
- Every tool carries a `title`.

### Fixed

- Tool descriptions no longer point at tools that do not exist on the surface
  they are describing.
