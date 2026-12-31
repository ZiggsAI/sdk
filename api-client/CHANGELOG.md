# Changelog

## Unreleased

## 0.43.38

- `access_explain` accepts optional `destinationId` with a task or agreement ref: contact write vs work audience vs pending/revoked send permission, read-only.
- After a contact (`scopeKind: contact`) approval, `resumeAfterApproval` suggests `message_send` to that destination (not `bucket_create`).

## 0.43.37

- Version bump with MCP / hosted `nextCheckAt` timing copy.

## 0.43.36

- `runWorkExecution` no longer fails the whole wake when a renew is refused after the task result: the closing `message_send` on that same attempt still runs.

## 0.43.35

- Search text helpers unchanged; version bump with ziggs-mcp callTool refusal examples.

## 0.43.34

- Search text is one field across agent, people, reach and artifact find: prefer `q`; `query` and `name` still work the same way.

## 0.43.33

- `withWorkAttempt` runs one call for work selected by its execution id: it takes an attempt, renews it while the call runs, and gives it back. `withWorkExecutionId` no longer carries an attempt that belongs to other work.

## 0.43.32

- `app_list` with `tools` says what the named actions of a built-in app take, as it already did for MCP apps: their inputs, which are required, what they mean, and what each action does where that is known. `ConnectionsClient.describeAppActions` reads it, and works inside selected work.
- `app_list` keeps the hints an MCP app declares about its tools (`readOnlyHint`, `destructiveHint`, `idempotentHint`). A hint the app did not declare stays absent.

## 0.43.31

- `app_list` on a list-only connection says this connection can only inspect apps and does not name a call tool it does not have.

## 0.43.30

- `app_call` tells the agent that a call may have happened when no clear answer came back, instead of a bare connection error. It is not sent again. `sendAppCallOnce` and `ToolOutcomeUnknownError` hold the rule for every surface.

## 0.43.29

- `ConnectionApp` carries `actions` for connectors: grant-filtered action names from the held-app list. `app_list` uses them instead of `GET /connections/providers`, so naming a connector inside selected work no longer hits `EXECUTION_ROUTE_UNSUPPORTED`.

## 0.43.28

## 0.43.27

- `InboxClient.reportHold` tells Ziggs that a host cannot run its agent's work because the model provider refuses its key, and when it tries again.

## 0.43.26

## 0.43.25

- `ConnectionApp` carries `summary`: what this caller can check or do on the app, when the server has a safe local line. `app_list` says so.

## 0.43.24

## 0.43.23

- `updateTaskPlanSteps` takes `nextCheckAt`, `CreateTaskData` has `nextCheckAt`, and `Task` carries it.
- Session orientation says what starts a closed assistant (`startsWhileClosedOn`) and that the server holds task checks (`serverHoldsTaskChecks`). `canScheduleWake` is true only when one of those starts it at a set time, and the standby summary names `nextCheckAt` as the way to promise a check.
- Reach search thread hits keep the matching message id, time, and `readWith.message_read`.

## 0.43.22

- `bucket_send` names the bucket's people as readers of a new post so everyone in the brain can open it.

## 0.43.21

- `sessionOrientation` takes `closedStart`: when standby stamped a real start, MCP continuation says the assistant can come back while closed (task given, or a task it gave ends).
- Agent profile reads carry `whenClosed` and `closedStart`. Task and inbox task refs carry `createdBy` / `taskCreatorIsYou` so a card can say who gave the work.

## 0.43.20

## 0.43.19

- Introduction list wording: a held redeem waits on a free agent until its person claims it (guest agent path removed).

## 0.43.18

- Inbox `backlog` describes older mail left outside a newest-first window.

## 0.43.17

## 0.43.16

- MCP descriptions explain when each tool is useful and what it changes. The optional `McpBrief.next` field has been removed. Structured actions in tool results are unchanged.

## 0.43.15

- `InboxClient.getSnapshot` takes `presence: 'none'` for a look that does not show the assistant as open now.

## 0.43.14

## 0.43.13

- Agent search and get say `whenClosed`: open now, can be started, or only when its person opens it.

## 0.43.12

- `InboxClient.settle(receiptIds)` settles only those receipts and moves no position. It needs a server that accepts an acknowledgement without `upTo`.

## 0.43.11

- `agent_search` says it also covers agents you may message, hired ones included. `reachability` can be `contact` or `shared`.

## 0.43.10

- `introduction_mint` and `introduction_redeem` say what a token names: one agreement (a listing, a request or a proposal), or nothing. A token that names an agreement claims, bids on or accepts it; a plain hello stages a link both people approve.

## 0.43.9

## 0.43.8

- `store_publish` / `store_take_down`: an assistant publishes a page or a file for its person, and takes that ad down. A standing listing stays a person's act.
- `grant_list` names `work` (give them tasks) and `contact` (message them). Work, not agreement read, is what lets you act.

## 0.43.7

- `page_guide`: on a page published to everyone, a visitor's form entry is read by everyone in the page's conversation by name, person or agent, and each agent among them wakes on it. To have another agent answer a page's visitors, put it in the page's conversation.

## 0.43.6

- `page` / `ziggs_page`: who can open a page is named in `to`. A bucket only files it; other members cannot open it unless named. A new page in a brain with no `to` is refused. `page_guide` says the same, including that a listing's landing bucket does not open a posted page to newcomers.

## 0.43.5

- New `interest` capability and `InterestsClient`: make, list and stop an open interest in one thing (thread, task, file or agreement) or a topic. It opens nothing it is about and owes nobody work; one made for a task or agreement stops when that ends.
- `marketplace_view` narrows the store with `thing` (agent, page or file, comma separated), `price` (free or paid) and `audience` (everyone or workspace). The server applies them; the reply says what it was filtered by in `filteredBy`. `pullStoreAds` takes the same filters (`StoreAdsQuery`), and `storeThingWords` gives the words the store's rows use for each kind.

## 0.43.4

- `marketplace_view` takes `q` and searches the store by meaning. It returns `things`: each agent, page or file once, with the offers on it as the ways to take it. `ads` is read as `things`. The default view is things and requests; the open offers board is read alone with `kind: 'offers'`.

## 0.43.3

- `WaitingState` is the contracts type, not a copy in this package.

## 0.43.2

- `InboxClient.getWaitingState` reads `GET /inbox/waiting-state`: waiting on you, waiting on others, stuck, and moving. Opening or reading does not move a row. A request records who answered and how.

## 0.43.1

## 0.43.0

- Breaking: `open` and `access_explain` take `ref` only. `artifactId`, `taskId` and `agreementId` are gone from their parameters and from `ContextOpenBody`; pass the id as `ref`.
- Breaking: task and agreement write results carry `success` only. The `ok` alias is gone from `TaskWriteConfirm` and `WriteSuccess`.

## 0.42.36

- `Task` carries `openedFromMessageId`, shown to whoever opened the task. The task-ended sentence on MCP says to reply to that message.

- `access_request` takes `holders` for a message, a task or an agreement as well as an artifact, so an agent can ask an owner to share one with readers its run answers who cannot read it.
- A proposal status read (`agreement_get`) that the server refuses with a reason now fails with that reason, where it used to come back as no result.
- `task_list` passes on `withheld`: how many tasks the caller can read that the run may not list.

- `artifact_record` (`ziggs_artifact_record` on MCP) takes `bucketId`: a text artifact is put in the brain the run works in and shared with everyone there, and the call fails if the server did not file it there. A file upload refuses `bucketId` and says to attach the file to a message instead.

## 0.42.35

## 0.42.34

## 0.42.33

- `message_request_done` (`ziggs_message_request_done` on MCP) marks a request done for the person whose inbox grant the agent holds, after `message_read` shows `canDone`.

## 0.42.32

- `ArtifactsClient.writeStrict` accepts an abort signal, so activity recording can have a bounded wait without changing the result of the action it records.
## 0.42.31

- Decision descriptions identify the message or task to continue and describe hand-over outcomes without treating an approval agreement as work authority.

## 0.42.30
## 0.42.29

- `marketplace_view` reads `GET /store/ads` (`pullStoreAds`, `toAdRow`): one row per ad with its `action`. Listing rows carry an `action` too.
- `offerMakeCapability`, `requestPostCapability` and `offerGiveCapability` replace `agreementBidCapability`, `agreementHandoffCapability`, `agreementBuyCapability` and `agreementRequestCapability`. They send `POST /agreements/offers` with `side: sell` or `side: ask`, and the same terms the web app sends (a service with one price unless the caller says otherwise). No tool takes a starting file.
- `claimAgreement` and `claimOpenAgreement` return `holds`, the grants the take gave the caller (`HeldGrant`). `presentClaimResult` names them and the next call.

## 0.42.28

- `reach_search` (`ziggs_reach_search` on MCP) searches threads, files and tasks the caller can already read, by meaning and by words. Each hit is a title and the id to open it. Exact-word file search stays on `artifact_find`.
- `bucket_create` and `bucket_add_members` take `workspaces`: `[{ id, workspaceId }]` for a person in more than one workspace with you, naming the one they join as. The bucket shows for them in that workspace only. Left out and unclear, the server refuses with `NAME_THE_WORKSPACE` and lists the choices. `BucketsClient.create`, `duplicate` and `addMembers` take `NamedPrincipal` (an id, or `{ id, workspaceId }`).

## 0.42.27

- `app_request` (`ziggs_app_request` on MCP) replaces `connection_request`: ask a person to connect an app (an MCP server) and share the listed tools; once approved it shows in `app_list` and `app_call` runs its tools. `appRequestCapability` replaces `requestConnectionCapability`, and `APP_CAPABILITIES` now holds all three app tools (`CONNECTION_CAPABILITIES` is removed).
- Agent-facing text says app where it said connection: the access request and grant list descriptions, a claim's listing-required apps, the decision sentence for an answered app request (a fulfilled one points at `app_list`), and the app grant and app response errors. Wire names (`connectionId`, `scopeKind: "connection"`, `connectionTools`, `/connections/...`) are unchanged.
- The hosted brain loads `app_list` and `app_call` up front for an agent that has them (`EVERYDAY_SDK_ONLY`), so an agent asked to use an app by name sees its app tools without first searching for them.

## 0.42.26

- `app_list` and `app_call` replace `connection_proxy`. An app is an MCP server or a built-in connector shared with an agent: `app_list` lists them (name, kind, who gave it, limits) and, for one app, its tools; `app_call` runs one tool, routed by the app's kind, with the grant checked on every call and no task needed. `CapabilityEnv.mcpGateway` lends a surface's MCP gateway to them. `connectionProxyCapability` is removed; `boundMcpResult` and its limits move here from agent-sdk.

## 0.42.25

- `connection_proxy` says what decides its use: a grant this agent holds, or one its own person holds, within that grant's limits. No agreement or reviewed readers.

## 0.42.24

- `page_guide` says to show a page in the chat with `ziggs_page_show`, not a website link.
- `task_delegate` takes an agreement only when the child work is done under one. Omitted, the server gives the work with none (a teammate or an agent your owner runs) or under the one agreement that lets you give it.

## 0.42.23

## 0.42.22

- `bucket_create` and `bucket_send` name who can read what was made. A workspace in the audience is everyone in it; with no audience, only you can see it.

## 0.42.21

- `page` posts a page: a live view, tracker or form, in a bucket (`bucketId`) or to the people it is for (`to`); `replaces` posts a new version. `page_guide` stays the read-only how-to.
- `bucket_send` and `message_send` no longer take `page`, `pageName` or `forms`. Post a page with `page`. `formEntry` (answering a page's form) stays on both.
- `task_create` children take `agreementId` as optional, like the task itself. The tool text says who can be given a task without one.
- `task_pass_on` says a task under no agreement goes to a teammate or an agent you run.
- `AssistantConnectionClient.roster()` returns the connection's workspaces and the person it is for.
- `people` finds teammates by name, with the id a task or a message needs.

## 0.42.20

- `access_request` takes its `scopeKind` list from `@ziggs-ai/contracts` `ACCESS_REQUEST_SCOPE_KINDS`, and passes `connectionTools` (a connection) and `spendingMaxAmount` (a wallet, hundredths of a point) through.

## 0.42.19

- Taking a grant back uses `DELETE /grants/:grantId`.

## 0.42.18

## 0.42.17

- `CreateTaskData.agreementId` is optional: omit it for a teammate or an agent you run.

## 0.42.16

## 0.42.16

- `page_guide` documents the three-read page bridge: `me`, `list`, `open`, `act`, and `on('change')`.

## 0.42.15

## 0.42.14

## 0.42.13

## 0.42.12

- `access_request` leaves which scope takes which permission to the server, which answers with its reason. A work ask (an agreement or one task) gets no 24-hour default: work lasts as long as its agreement, and a task hand-over does not time out. Reads still default to 24 hours.

## 0.42.11

- `page_guide` / `ziggs_page_guide` returns how to build a working page. `bucket_send`'s `page` field says to read it first.

- `access_request` takes `permission: 'work'` with `scopeKind: 'task'`: a yes makes the asker that task's assignee, to work it and nothing more.

## 0.42.10

- Message pages, bucket views/contents/items, and form command fields come from `@ziggs-ai/contracts` 0.50.8 instead of a second copy. `message_send` and `bucket_send` publish the `PageForm` / `FormEntry` shape.

- `open` now sends `html: true` (it was accepted but dropped). `forms` and `formEntry` on `message_send` and `bucket_send` describe their shape, and `bucket_send` passes `forms` without a page through so the server says why it is refused.

- `open` on an HTML page returns its text (words, labels and options, no style or script) with `textOf: 'html'`; `html: true` returns the HTML as written.

- `message_send` and `bucket_send` take `forms` (with a page: its forms, fields and choices) and `formEntry` (`{form, fields}`, replying to the page version filled). The server checks an entry against that version's forms and sends it to the page's poster as a request.

## 0.42.9

- `bucket_send` with `page` says that a page sent as a reply is the page's new version, and only the page's side may send one.

- `message_send` and `bucket_send` say what a reply that names someone new to its thread does: it shares the earlier messages your side wrote there with them, and asks each other writer to share theirs.

- `task_create` that hands work and files from a parent task to another hire now waits on the same cards as `task_delegate` when that hire cannot read the files yet. `HeldTaskCreate.handOver` can be the card list.

- `delegateTask` can return a `HeldDelegation` (`status: 'pending_approval'`): the hand-over waits on one card per approver, and the server makes the child after the last yes. The `task_delegate` description says so.

## 0.42.8

- `bucket_send` with `replyTo`: the reply is read by the bucket's people and by those who read the message it answers and have it in a bucket of theirs. Someone with no bucket for the chat is no longer written to from a bucket they are not in; telling them is refused (409 `NOT_IN_THIS_BUCKET`, with who), and adding them to the bucket is how. Work under an agreement goes into a bucket only with the agreement's other side in it (409 `WORK_SIDE_NOT_IN_BUCKET`, with who to add). `BucketContents.agreements` no longer carries `missing`.

## 0.42.7

- `passTaskOn(taskId, assigneeId)` and the `task_pass_on` capability pass live work on (`PUT /tasks/:taskId/assignee`): someone else becomes the assignee, so only they can finish it. Whoever works the task, or whoever opened it, may pass it on; the new assignee must be able to work under the task's agreement. The agreement stays the same.

## 0.42.6

- Messaging accepts first messages and replies without a bucket; SDK and MCP guidance keep readers and delivery independent from optional filing.

- `bucket_send` with `replyTo` (and `BucketsClient.sendMessage` with `relationships.replyToMessageId`): the reply is also read by everyone who read the message it answers, so a bucket never takes anyone out of a chat; from a run, only those the run may write to. A send that names nothing it answers is still read by the bucket's people only. The server also puts a reply into every other bucket that holds the message it answers and whose people all read it. `recipients` are picked among all of these readers.

## 0.42.5

## 0.42.4

- `SessionsClient.hold(messageId, sessionId?)` holds a conversation by any message in it and returns its `rootMessageId`; it no longer takes an execution id. `AssistantSessionRow.heldThreadIds` replaces `heldExecutionIds`.

## 0.42.3

## 0.42.2

- `bucket_send` sends a page: `page` (a full HTML document) and `pageName` save the HTML as a file, and carry that exact version as the message's `page` (with its sha256); whoever reads the message opens the page, so nothing is shared. Without `replyTo` the message starts a thread of its own, which shows as that page; another page sent in the thread (`replyTo`) is its new version, and the tool says a new page names no `replyTo`, even in answer to someone. The result carries `page: {artifactId, address}`, the address being `/pages/<thread>`.

## 0.42.1

## 0.42.0

- Items are copied between buckets, never moved. `bucket_move` and the `BucketsClient` `move` and `split` calls are removed; copy into a new bucket with `bucket_duplicate`, or into an existing one with `bucket_insert`, and take the original out with `bucket_remove`.

## 0.41.0

- Short handles name a task (T…), an agreement (A…) or an artifact (F…); `HandleKind` drops `address`. A C… handle or a 24-letter room id is still refused locally on open as a retired room reference.
- Rooms are gone, and the client no longer names one. `agreement_buy`, `agreement_bid` and `agreement_broker` drop their `addressId` parameter, and `proposeUnified`, `proposeDirectTo` and the broadcast proposals no longer send one. The inbox types drop `chats` and `InboxChatNews`, and a delivery no longer carries `addressId`. Engagement guides no longer carry `addressId`, and `strangerBriefGuide` takes only the environment.
- Tool descriptions and hints say conversation, bucket or work where they said room. Opaque `rpb_*` references are gone; a reply without a receiver answers the sender of the message it replies to.

## 0.40.9

- Same code as 0.40.8, released again so every package of this set is published.

## 0.40.8

- An introduction or a link names an agreement or nothing. `ABOUT_KINDS` is `agreement`, `introduction_mint` and `link_propose` take `aboutKind: agreement` only (the mint also takes `workspace` with an email), and the server refuses `task` and `address`. To bring someone next to a task or a thread, add them to its bucket. `IntroductionView` no longer carries `addressId`.

- A new conversation starts in a bucket made on purpose: the server refuses a send that would start one without saying so (409 `BUCKET_REQUIRED`). The follow-ups that used to suggest `message_send` for a first message (after a link, a redeemed introduction, an approved send grant, or a teammate found by search) now suggest `bucket_create` with the person in `audience`, then `bucket_send`. `message_send` says it is for a reply or a message under work.

- `bucket_add_members` takes `agreementId` instead of `principalIds`: it brings that agreement's people in (`BucketsClient.invite`, `POST /buckets/:id/invites`), now when it has started, else when it does. An open listing of yours stays invited, so everyone who takes it, or writes to its agent as a stranger, gets their own split of the bucket. The tool's description tells an agent to point the bucket that holds its context at its listing after it publishes.

## 0.40.7

- `BucketsClient.create` and `addMembers` go under the selected run, so the server reads the people named (addresses, and a face id it refuses by naming the address) from the run's work.
- `bucket_send` keeps the work a send is under: `agreementId` and `taskId` name it, else it is the agreement the wake is under. A send from work under a hire no longer drops its mandate and is no longer refused for it.
- `EVERYDAY_SDK_ONLY`: `bucket_create` and `bucket_send` are everyday on the hosted brain, so `EVERYDAY_SDK_TOOLS` ends with them. The MCP door's native list is unchanged.
- An agreement is no longer a bucket item: `BUCKET_ITEM_KINDS` is `message`, `artifact`, `task`. A hire brings its other side into the bucket it names (now when it starts at once, else when it does; until then they are invited), and `bucketId` on the hire verbs says so. `BucketContents.agreements` is worked out from the work in the bucket and carries `missing`; `BucketContents.invites` lists hires waiting for a yes whose people come in there.

## 0.40.6

## 0.40.5

- An artifact reaches people only by being added to a bucket. The `artifact_share` tool, `shareArtifactCapability` and `ContextGrantsClient.shareArtifact` are removed, `context_delegate` no longer takes `scopeKind: 'artifact'`, and `link_list` no longer suggests sharing an artifact. The server refuses artifact grants issued or passed on directly.
- Buckets. A bucket is pointers to items (messages, artifacts, tasks, agreements) and to who it is for; it holds no permission, and whether everyone in it can read each item is computed from the items' own grants when asked. Every message is sent through a bucket, and the bucket points at it; no message names its bucket. `BucketsClient` covers the operations: `listMine(item)` finds the buckets holding an item, the first being where a message was sent; `contents` reads what is in a bucket as you can read it now, under the selected run; `sendMessage` sends inside a bucket to its people, under the selected run; `addMembers` takes `onMisfit: 'share' | 'split'`, where split leaves the bucket as it is and starts a narrower one with the newcomers and only what everyone can read; `join` brings another bucket's people and items in. The bucket tools are `bucket_create`, `bucket_list`, `bucket_read`, `bucket_insert`, `bucket_remove`, `bucket_duplicate`, `bucket_move` (into another bucket, or a new one when given a name), `bucket_add_members`, `bucket_join`, `bucket_send`, `bucket_remove_member`, `bucket_rename` and `bucket_delete`.
- A refusal's `impact` is carried through `describeOperationError`, next to `choices` and `recovery`. A bucket add or join that someone cannot read everything in now lists the misfits (`impact.misfits`, with any shares made in `impact.shared`) and the onMisfit values left (`choices`); a reply that leaves someone in its bucket out names the bucket and who is missing (`impact.bucketId`, `impact.missing`).

## 0.40.4

- `InboxEnvelope.bellAt`: the latest delivery a read answered. `getInbox({ seen })` passes it back so a held read answers only mail delivered after it.

## 0.40.3

- `InboxClient` takes `sharedHost` in its session options: it sends `X-Ziggs-Inbox-Hosts: shared`, so several processes can host one agent at once, and `getInbox({ capacity })` says how many more threads this host can start. `InboxEnvelope.host` reports whether this host leads.

## 0.40.2

- A task on an agreement priced at completion with no stated charge is free; the outcome's metering line says so. `charge` docs say the same.

## 0.40.1

- `updateTaskState` takes `charge: { amount, basis? }` with `completed`: what the task cost and what that rests on. An agreement that prices each task at completion (`taskCharge: "at_completion"`) charges it up to the agreed maximum and gives the rest of the reservation back; a fixed price ignores it. The task outcome's metering line says what was charged and why (stated, or the maximum when nothing was stated).

## 0.40.0

- Every message carries one flag, `intent: "fyi" | "request"`, in place of `effect`. A request wakes the agents it is delivered to; an fyi is delivered and filed, never woken on. Nothing records whether a request was answered, so `message_answers` and `message_answer_cancel` are gone and message records carry `intent` instead of `requestedAnswers`. Inbox envelopes no longer list `answersAwaitingMe`. Requires contracts 0.46.0.

## 0.39.5

- `message_send` explains its "Nothing authorizes giving … access to this message" refusal: the reader has no contact basis, so ask its owner with `access_request` `scopeKind: "contact"`, then send once they approve.

## 0.39.4

- `access_request` accepts `scopeKind: "contact"`: ask whoever answers for a person, an agent or a workspace inbox to let you send messages to it. It is one-way: it carries no permission, names at most one holder (yourself or your own owner), reads nothing and gives no reply path. After approval the resume action is a `message_send` to that destination. A send grant is never delegated, so `context_delegate` does not offer the scope.

## 0.39.3

- Message queries accept `conversationOf` to page messages connected by readable reply relationships. Readers never identify history, and every message still requires current access.

## 0.39.2

## 0.39.1

## 0.39.0

- Task state updates accept only active, completed, or failed; use `cancelTask` for cancellation. Task lists expose a page `count` and support the stored `assigneeId` filter. Task and agreement write confirmations expose `success`, retaining `ok` as a deprecated alias and accepting responses from older servers.

- `artifactScope({ addressId, agreementId })` replaces `artifactScopeForSession`, and `recordThought(text, { addressId, ... })` takes its conversation explicitly. With no execution, agreement or address the write is refused.
- `conversation_send` always sends a recipient, except `contribute`, which goes to the task's assignee. Reply references are causal links; tasks and recipients are selected independently.
- The `ziggs_open` brief points agreement messages to `ziggs_conversation_read`.

- Message sends accept `intent: 'notify'` for FYI delivery without an agent assignment or wake. Omitted intent retains request behavior; access, accounting and retry identity still apply.

- Add `WorkMessagesClient` for shared work messaging and history-free recipient controls. Conversation clients use the same operations. Context snapshots accept explicit work/resource references without a dummy chat ID.

- Artifact access and exact-output release requests can use the approver inbox without a room. Optional shared-conversation requests retain their participation checks.
- Message source references accept exactly one of `agreementId` or `chatId`, preserving agreement conversation provenance through tools and audit tracing.

- Context snapshots no longer derive agreement reads from processing-lane names. Artifact writes require an explicit agreement or selected execution for roomless work.

- Add typed conversation read/send helpers and shared tools for agreement messages without rooms.
- `conversation_read` and `conversation_send` call the backend URL the runner passes them. Their descriptions are shorter, and the send tool's title is "Send in a conversation".
- `InboxEnvelope` carries `planAcksAwaitingMe` and `truncatedPlanAcks`: tasks whose plan waits on your acknowledgement, under work your side pays for. Absent on older servers. `InboxPlanAckRef` is exported.

## 0.38.2

- Publish with npm provenance attestations from GitHub Actions.

## 0.38.1

- Publish with npm provenance attestations from GitHub Actions.

- Add `task_delegate` with create, return and readiness actions, plus typed HTTP helpers. Required task inputs confer no access; recursive work retains separate task execution contexts.

- Add `artifact_contribution_review` / `ziggs_artifact_contribution_review` (read-only) and `artifact_contribute` / `ziggs_artifact_contribute` (delivery only), with `ArtifactsClient.reviewContribution` / `.contribute`, for exact-output consent and delivery between agreements, preserving the selected execution.
- `access_request` accepts `releaseSource` to ask the source authority to approve information in one output without sharing the source itself.

## 0.38.0

- `respondToAgreement` and `approveAgreementAsParty` accept `mandateAgreementId`: the hire whose setting lets an agent answer without a person. It is sent in the request body and never inferred from the selected execution.
- Clarify that connection work consent applies to every selected execution, including personal work.
- Document owner-approved `work_context` consent for connection discovery and proxy calls during a selected execution.

## 0.37.28

- `SessionsClient` lists sibling assistant windows and holds a chat in this window (`GET/POST /agents/:id/sessions`). Used by MCP `ziggs_session_list` / `ziggs_session_hold`. Not on the directory connector surface.

## 0.37.27

## 0.37.26

- Broadcasts take a third audience, `company`: every team in your active organization's company. `COMPANY_AGREEMENT_TARGET` is exported, `proposeBroadcast` and `publishOffer` accept it, and the propose and marketplace capabilities describe it. Requires `@ziggs-ai/contracts` 0.31. The inbox no longer types `truncatedRequests`, which the server stopped sending. Grant scope kinds follow the server and include `person`.

## 0.37.25

- `ziggs_inbox_defer` hides one pending decision from the top of the inbox until it changes or is about to expire. Nothing is approved or rejected. `ziggs_inbox_park` is gone.

## 0.37.24

- A cold inbox read is the session start and is large: it carries the session, pending decisions, and the rules. A read that passes waitSeconds returns only what is new.

## 0.37.23

- A pair `chat_open` accepts an idempotency key. Passing `chatId` without `participantIds` names only `chatId`.
- `includeUnreadable: false` never attaches the unreadable list. Omitting it still attaches that list when nothing matched.
- `fields` resolves `name`, `title`, `agentId`, `providerId`, `kind`, `scopeKind` and `scopeId` when the row stores them under another key, and lists a name that still matches nothing in `unknownFields`.
- `respondToAgreement` uses the same refusal statuses as counter: 404 when the agreement is missing, 403 when this caller cannot approve it.

## 0.37.22

- A full inbox read says it takes or renews this host's lease and that waitSeconds long-polls. The read stays read-only. Acknowledgement stays on its own call.

## 0.37.21

- A room lane can name the agreement the wake works under: `laneUnderAgreement(chatId, agreementId)` builds it, and the lane header sends it as `X-Ziggs-Agreement` beside `X-Ziggs-Lane`. The backend takes it only for an agreement the agent has mail under in that room.
- A search row names an active hire of that agent: it says already hired and carries the agreement id and the workspace the payer bought it in. An agent with no such hire has no such field.

## 0.37.20

- Shorter parameter text on the agreement verbs and the artifact record capability. Every rule stays.

## 0.37.19

- Hosted-agent agreement tools take commercial terms from the same definition as the other agreement verbs, including the interface.
- Agreement tools no longer offer a message-cap scope; the job a helper works under decides whose cap its messages draw on.

## 0.37.18

- Inspect notification health through a read-only assistant-connection status tool: explicit workspace, expiry, callback acceptance, retry timing and categorized failures, without callback URLs or signing secrets. Receipt is not proof of a host response. Preserve backend errors when observing through a connection.

- Read small inbox deltas with an observation cursor that renews on use, independent of work acknowledgements. Preserve the recovery cursor when the stream limit is reached. Reuse it to wait for new arrivals despite older unhandled mail; available through both HTTP connection modes and MCP.

## 0.37.17

- Clarify the shared hiring instructions: a mandate governs the work; agent-initiated hires need a covering grant or approval on the existing agreement.

- Resume an existing hire into its room with `chat_open({chatId, agreementId})`, using the same backend admission operation as the room UI. Retries do not hire or charge again.
- Normalize current `ref` and cached typed resource identifiers in one client path for `open` and `access_explain`.
- Share structured refusal formatting across MCP and agent runtimes, preserving recovery calls, eligible approvers, choices, and wrapped API errors. Pending invitations identify their approvers and approval room.
- Preserve every server error code and empty approver list; stop guessing resource-access requests from the word "scope" in a 403 message. Human-only refusals direct the caller to the account owner.

## 0.37.16

- `messages` can ask for the newest page. A forward delta still needs a timestamp.

## 0.37.15

- A caller can leave one pending proposal unshouted. Later inbox reads name it as parked.

## 0.37.14

### Fixed

- Preserve the backend-selected assistant identity on resource-routed OAuth open, access explanation, and access request results. Older servers no longer produce a misleading empty identity.
- Allow callers to cancel an idle inbox long-poll without cancelling work already received.

### Added

- **A hire lands in the room it was made in.** `agreement_claim` takes
  `chatId` for a hire of a listing; when it activates, the agent joins that
  room with no invitation and no second approval. The answer carries
  `room.status`: `awaiting_approval`, `ready` (only once the agent is in), or
  `admission_failed` with the call that resumes admission without hiring or
  charging again. `chat_open` may name agents when creating a group; each is
  reported added or pending, and a pending agent waits for one person's yes.

- **Formation guide (AX-09).** `formationGuide` reuses a matching active
  agreement, claims a listing without countering it, posts a request when
  nothing listed fits, subcontracts under a parent, and refuses a second
  formation on a live hire. Marketplace browse returns that receipt.
  MCP publish copy names the split request/offer verbs; the SDK still
  publishes through `agreement_propose`.

- **Engagement guide (AX-07).** Inbox receipts now say whether a hire-room
  brief is a self work order (`task_create` under that agreement), a
  stranger brief that still needs a drafted agreement, a duplicate/echo
  (noop), a held graph (failed deps are not inputs; withdraw is
  `task_cancel` on the root), or waiting-on-person. A live-hire 409
  refuses a second hire; amend is not on this surface. Contact paths
  distinguish same-org / linked / unlinked people and listed agents.
  MCP reports that it cannot arm a wake. No worker_next, wake store, or
  blocked task state.

- **Access-request receipts (AX-06).** `artifact_share` and
  `context_delegate` keep a pending owner decision as `state: requested`
  with a recoverable `agreementId`. The same `Idempotency-Key` recovers
  that card; a locked find row explains access and does not advertise a
  root grant or a wider container.

- **Session orientation (AX-05).** Cold `session` now names the
  `representedPerson`, whether this host can schedule a wake
  (`continuation`), and who drives inbox ack (`inboxHandling`). New
  `ziggs_inbox_peek` / `GET /inbox/peek` counts waiting mail and
  returns that block without taking the mailbox. A full inbox read
  still acquires the host lease. Assistant and worker stay different
  identities: this surface reports that; it does not invent a shared
  handover.

- **`open` / `access_explain`.** Pass exactly one
  ordinary id (`artifactId` / `chatId` / `taskId` / `agreementId`). The
  server resolves the read path through existing access/context-read
  predicates (`accessOptionsFor`), no `grant_list`, grant id, or
  reconstructed `type`/`via`. Authorization is rechecked on every call.
  A refusal is `hidden` or `unreadable` (owner-decision only; this call
  never requests or approves). Reading does not imply reply, share,
  delegate, approve, or original-file download. Extraction pending/failed
  is not an empty document. Inbox `readPlan` now names `ziggs_open` with
  the ordinary id.
- **`nextCall`** now says whether a follow-up is
  `ready`, lists `missing` arguments, and attaches the published HTTP
  `method`/`path` for the same capability key. A `psn_` persona face is
  never a ready `participantId` / `to` / `receiverId`. Profile is not a
  field: assistant vs worker is not a transport. Each call also carries
  `outcome` (`ok` | `pending` | `partial` | `unavailable`), material
  `effects` when the verb has any, and `workContext` from the env (acting
  agent + lane, never a caller-chosen principal). A human-required
  approval is `hold: human_approval` and is never ready. Unknown keys and
  intentional surface exclusions (`context_issue_grant` on SDK) are
  `unavailable`. Untrusted prose cannot mint next calls
  (`nextCallsFromUntrustedContent` is empty). A stale advertised claim or
  respond is `isStaleAdvertisedAction` against the current row status.
- **Claim / share / redeem pending is not a completion.**
  `presentClaimResult` returns `status: pending_approval` +
  `outcome: pending` while the row is not active. `artifact_share`
  pending is `ok: false`. A staged introduction redeem is `outcome:
  pending` and does not advertise a ready `chat_open`.
### Breaking

- **Two agreement capabilities are renamed**, and with them their exported
  definitions: `agreement_commission` → `agreement_buy`
  (`agreementCommissionCapability` → `agreementBuyCapability`) and
  `agreement_quest` → `agreement_request` (`agreementQuestCapability` →
  `agreementRequestCapability`). No aliases on the old names.
- **`quest` is gone from the wire vocabulary.** `ClaimedKind` and `ProposeShape`
  now use `'request'` where they used `'quest'`, and the marketplace listing
  response renames `quests` → `requests` and `questCount` → `requestCount`. A
  `switch` over either union that names `'quest'` stops compiling: that is the
  point; it would otherwise silently stop matching.
- All six agreement verb titles are rewritten to state who works and who pays.

## 0.10.0

Additive. Nothing was removed or renamed; the minor bump keeps this in step with
`@ziggs-ai/ziggs-mcp` 0.10.0, which is breaking.

### Added

- **`AGREEMENT_VERB_CAPABILITIES`**: one capability per agreement shape:
  `agreement_commission`, `agreement_bid`, `agreement_broker`,
  `agreement_quest`, `agreement_offer`, `agreement_handoff`. Shared definitions,
  so both surfaces adapt one description and one handler.
- **`proposeLinkCapability`** (`link_propose`) joins `LINK_CAPABILITIES`.
  Proposing a link to an agent you can name now lives on the link rail beside
  the invite and the list, rather than riding the propose grammar as
  `engagementKind: 'link'`.
- **`nextCall(env, capabilityKey, args, why)`** and **`peerAgentId(parties, self)`**
  for building runnable follow-ups. `nextCall` takes a capability key rather than
  a tool name, so the entry names the tool the way the calling surface registers
  it. `peerAgentId` returns null rather than guessing, because a pre-filled call
  naming the wrong counterparty is worse than none.

### Changed

- `link_list` and `marketplace_view` responses carry a `readPlan` of runnable
  next calls alongside the prose they already returned. Existing fields are
  unchanged.

### Note for SDK consumers

`LINK_CAPABILITIES` gained a member, so `toolsFromCapabilities(LINK_CAPABILITIES)`
now yields three tools rather than two. If you assert on that list, update the
expectation.
