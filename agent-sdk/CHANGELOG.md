# Changelog

## Unreleased

## 0.49.49

- Uses api-client 0.43.38: `access_explain` destination contact facts; contact approval resumes with `message_send`.

## 0.49.48

- Hosted `task_create` and `task_update_plan_step` expose `nextCheckAt` with the same 30-second server-check timing as MCP.

## 0.49.47

- After task_set_result closes this wake's task, message_send still runs as conversation so the closing reply can leave.


## 0.49.46

## 0.49.45

- `task_create` asks for the outcome taken on and when it ends in `description`; next steps go in the optional plan.

## 0.49.44

## 0.49.43

- `app_list` with `tools` says what the named actions of a built-in app take, and keeps the hints an MCP app declares about its tools.

## 0.49.42

- Pins `@ziggs-ai/api-client` 0.43.31 so list-only `app_list` notes stay in sync.

## 0.49.41

- `app_call` on an MCP app reports a lost reply as unknown, as `createMcpAgent` does.

## 0.49.40

## 0.49.39

- An app call from an MCP agent is sent once. When no clear answer came back, the agent for a user's own app used to send the same call up to three times, so one change could be made more than once. The agent is now told that the outcome is unknown and to check in the app first. Looking up the user's connection is still tried a few times.
- When an app has ended the session, the agent's next call opens a new one. It used to fail until the agent restarted.

## 0.49.38

## 0.49.37

- When the model provider refuses a key (usage limit reached, balance spent, key revoked), agents using that key stop calling the model. One call is tried after 5 minutes, then 10, 20 and every 30, and the waiting work runs once one is answered. The host tells Ziggs, so a task it holds can say why. Before, every agent kept trying about twice a minute per task.
- An agent that marks its task as waiting on somebody is no longer woken by that mark. The task came back with the next mail as if it were new, and the agent spent two or three model calls finding only its own update. The answer, a planned check or any other change to the task still wakes it.

## 0.49.36

## 0.49.35

## 0.49.34

- The hosted `message_send` tool says a request records who answered it (a reply in its thread, or Done). It used to say nothing recorded that.

## 0.49.33

- Context summary keeps each message's task link and taskStory role.

## 0.49.32

- A task that keeps failing (for example while the model's usage limit is reached) is now retried further and further apart, up to 30 seconds. It was retried about every 2 seconds without end.

## 0.49.31

- A task refused for an input its readers cannot read is tried again after 2 minutes, then 4, then every 5, or as soon as new mail arrives. It was tried about every 30 seconds, and it slowed down the agent's other mail.

## 0.49.30

- Hosted instructions match `bucket_send`: a new post in a brain is read by everyone in it.

## 0.49.29

## 0.49.28

- Agents that do not name a model now run on Claude Sonnet 5.6 instead of Sonnet 5.5. The price per token is the same. Sonnet 5.6 thinks at medium effort by default, where Sonnet 5.5 used high. To stay on Sonnet 5.5, set the agent's model or `LLM_MODEL` to `claude-sonnet-5-5`.
- Claude agents now use Claude Agent SDK 0.3.355 or later in the 0.3 series, the first version that knows Sonnet 5.6.

## 0.49.27

## 0.49.26

- Claude agents now save the model's thinking summaries as thoughts, so a turn that only calls tools shows why. Models that take only a fixed thinking budget (Claude 4.5 and older) are unchanged.

## 0.49.25

## 0.49.24

- A task refused for an input its readers cannot read now finds the input in the refusal's access request, so the request to the input's owner is sent.

## 0.49.23

- Depends on `@ziggs-ai/api-client` 0.43.18 (newest-first inbox backlog wording).

## 0.49.22

- When a task is refused because not everyone working on it can read one of its inputs, the agent now asks that input's owner once to let them read it. Before, the task waited with nobody told.

## 0.49.21

- Claude agents now use Claude Agent SDK 0.3.353 or later in the 0.3 series, which supports server-side checks for auto mode.

## 0.49.20

## 0.49.19

- While it waits for tasks, `ziggs standby` no longer shows its assistant as open now, so the assistant reads as one that can be started.

## 0.49.18

- Notes an agent saved about a Brain are gone after an item leaves it, or the Brain cannot be read, including after a restart. The store hosted agents use by default can now clear a note.

## 0.49.17

- Every hosted Claude agent has `access_request`. Its rules name that tool, `app_list` and `app_call` only when the agent holds them, so a missing tool is not reported as a filed card or a loaded app.

## 0.49.16

- The unused cross-wake turn budget is gone. A new machine per wake never tripped it; the platform step limit is the loop stop.

## 0.49.15

- `wakesOn: 'tasks'` runs the task that waited longest first, and leaves a task alone once it has been refused four times, until there is news about it.

## 0.49.14

- Agreement context no longer names a wake ceiling. A count of agent runs is not a limit.

## 0.49.13

- `wakesOn: 'tasks'` wakes an agent only for tasks assigned to it and for the end of a task it gave. It never takes the inbox or marks other mail, so it runs beside the person's own open session.
- A handler brain's wake ends within a few seconds of its task being paused, stopped or cancelled, also when the handler calls nothing while it works.

## 0.49.12

- Every hosted Claude agent that can browse the store also has `agent_search`. Its rules name only the discovery tools it holds, and a failed search is not reported as an empty one.

## 0.49.11

## 0.49.10

## 0.49.9

## 0.49.8

- Hosted tools include `store_publish` and `store_take_down`: publish a page or a file for the person, not a listing.

## 0.49.7

## 0.49.6

- `page` names who can open a page in `to`. A new page in a brain with no `to` is refused.

## 0.49.5

- A hosted agent that was asked something and ended its turn without sending anything gets one more turn, told that nobody reads its closing text. Before, the answer it had written there was dropped and the person got silence.

- An agent that opens a task for itself in a message wake is no longer woken a second time for that task while the first wake is working under it. The second wake ran beside the first and did the same job again, so writes happened twice.

- Every hosted agent has `bucket_rename`, so an agent that meets someone under a placeholder name can call the bucket after them once it knows who they are. The backend still decides who may rename a bucket.

- The work check reads only the task. It no longer reads the task's agreement, so an agent given a task by someone who cannot read that agreement can save its work and close the task. The `AGREEMENT_INACTIVE` refusal is gone: a task whose agreement ended is closed by the backend and refused as `TASK_NOT_RUNNABLE`.

## 0.49.4

## 0.49.3

## 0.49.2

- The hosted brain is told a request records who answered and how, and that `waitingOn` stays until the next write sends it again.

## 0.49.1

- The hosted Claude brain is told that Ziggs chat shows message text as Markdown, so it writes a list as bullet lines instead of inline (1) (2) inside a paragraph.
- The hosted Claude brain files anything that needs a person's yes as a card (`access_request`), never a link or steps, and is told a yes typed in chat records no approval.
- The hosted Claude brain is told a run reads and writes only what everyone it answers can read, and that a refusal about other readers is fixed by an `access_request` naming them in `holders`.
- The hosted Claude brain opens a new task when the one it worked under was closed with work left, addresses people rather than their assistants, and does not resend an unchanged blocked status.

## 0.49.0

- Breaking: `AgreementService.revoke` and `fulfill` resolve to `{ success, agreement }`; the `ok` alias is gone.
- Plan tool results carry `success` only; the `ok` alias is gone.

## 0.48.40

- An agent told that a task it gave has ended is told to report by replying to the message the task was opened for (`openedFromMessageId` on the task), where it used to start a new conversation or tell nobody.
- `artifact_record` runs without a task. An agent asked for something in a message can write it down as a file without opening a task for itself first. When the call names a task, or the wake already works under one, the file is still checked and filed under that task.

## 0.48.39

## 0.48.38

## 0.48.37

- Every Claude-brain agent and every `createMcpAgent` agent can make a file: `artifact_record` is a default tool, loaded up front on the hosted Claude brain, and the MCP agent's idle state and task intake bind it to an action so the model is offered it. A step-by-step agent woken in a brain is told the brain's name and that files it records go there.
- A `task_create` the server answers with an already cancelled task fails with the server's reason instead of counting as given. Its idempotency key now includes the brain, so a create in a brain and the same create without one are different writes.

## 0.48.36

## 0.48.35

- Approval resumes the original message or task with its decision reason. Hand-over approval and completion run through the creator’s task pointer and grant, without opening the approval card.

## 0.48.34

- The first message an agent sends under an agreement it just took with `agreement_claim` (a `message_send` naming that agreement as its mandate) runs in that agreement's own execution instead of the run it was called from. Any other send keeps its run. A claim that gave a contact grant on an agent says so in `next`.

## 0.48.31

- The listing tool is `offer_make` (it was `agreement_bid`), and the protocol text names it. A claim through the protocol runner carries `holds` and the next step.

- A tool call inside a run bound to a request, with no agreement or task, now writes its `operation_started`, `operation_completed` and `operation_error` rows under that run, so a plain request-and-reply thread shows the agent's tool calls as well as its thoughts. A lane with no run still writes none.

## 0.48.30

- Hosted agents get `reach_search`: threads, files and tasks they can already read, by meaning and by words.

## 0.48.29

- A posted request that reaches a hosted agent always wakes it. Tag compare that dropped every request (none of our agents set tags) is gone.

## 0.48.28

- `appRequestTool` (`app_request`) replaces `requestConnectionTool` (`connection_request`) in `APP_TOOLS`. The needs gate gives an agent its one turn to ask when it holds `app_request`.
- What an agent and its person read says app where it said connection: an unmet need is "a GitHub app" or "an MCP app" and the refusal asks the app's owner to share it, checkout refusals name a GitHub app, the per-user MCP prompt asks the user to approve the app request, and a task with no agreement says only that it costs nothing.

## 0.48.27

- `APP_TOOLS` (`app_list`, `app_call`, `connection_request`) replaces `CONNECTION_TOOLS` and `MCP_CONNECTION_TOOLS`. `app_list` lists the apps shared with the agent, MCP servers and built-in connectors alike, and one app's tools; `app_call` runs one tool, routed by the app's kind, with the grant checked on every call. `connection_proxy`, `connection_list_grants`, `mcp_tools_list` and `mcp_tool_call` are removed.

## 0.48.26

## 0.48.25

- `task_create` with no `agreementId` reaches the server, which decides what the task carries; it used to return nothing.
- A task given with no agreement now says so in the wake: it costs nothing, and no agreement's connections apply to it.

## 0.48.24

## 0.48.23

- Hosted agents get `page` with the default bucket tools, beside `page_guide`.
- `people` (discovery tools) finds teammates by name.
- `task_create` says who can be given a task without an agreement: your person, a teammate, or an agent your owner runs.

## 0.48.22

- An agent's own `wake_at` that is refused because the work's audience or authority changed since it was set now runs once under a freshly prepared execution context. Before, every retry reused the ended context and was refused again.

## 0.48.21

## 0.48.20

- `task_create` takes `agreementId` only when the work is done under an agreement.

## 0.48.19

## 0.48.18

## 0.48.17

## 0.48.16

## 0.48.15

## 0.48.14

## 0.48.13

- Hosted agents get `page_guide` with the default bucket tools, so they can read how to build a page before `bucket_send`.

## 0.48.11

- `task_create` that hands work and files from a parent task to another hire now waits on the same cards as `task_delegate` when that hire cannot read the files yet. `HeldTaskCreate.handOver` can be the card list.

- A delegation the hire cannot read yet waits instead of failing. `task_delegate` create can answer `pending_approval`: the server sent one card to each person who must say yes, and makes the child after the last yes. The task-wake work signal now says to wait for it instead of filing access requests.

## 0.48.10

- A task wake says which of its own proposals were answered. The inbox loop passes each input's `reason` to the task executor (`TaskInputRef.reason`), and the Claude prompt turns an approved or declined proposal made from the task into a work signal: give the hire its first task with `task_delegate` (`task_create` on the hire is refused from inside the task), or report a decline.

## 0.48.9

## 0.48.8

- Hosted agents get `task_pass_on`: an agent that opened a request and got no answer in time sends it up by making someone else the assignee, instead of cancelling it and asking again.

## 0.48.7

## 0.48.6

## 0.48.5

## 0.48.3

- A task an agent opens for itself is taken up at once. The server never rings an agent with its own write, so the inbox's held read used to wait for unrelated mail before the task woke the agent (minutes in practice). The inbox loop now reads again as soon as `task_create` opens a task assigned to the agent. `InboxLoopHandle.rereadNow()` does the same for any host.

## 0.48.1

## 0.48.0

- The `bucket_move` tool is removed. Items are copied between buckets, never moved: `bucket_duplicate` copies into a new bucket, `bucket_insert` into an existing one.

- An agent keeps no conversation of its own. The default session resolver lanes a message by its agreement, then its bucket, then the message itself; `NormalizedEvent` drops `addressId`. A wake's destination, a saved wake, telemetry, the wake gate request, `recordReport` and the tool context no longer carry `addressId`, and a tool's lane comes only from `sessionId`. Tool operation records are written only for a wake with work (an agreement or a task).
- Proposals and sub-agreements from the protocol tools name no conversation. `dispatchProtocolOp` keeps its third argument for call compatibility and sends nothing from it.
- The inbox marks the messages it hands over with `fromInbox`; a session keeps that message's agreement as `messageAgreementId`.
- The hosted protocol, the FSM prompt and tool descriptions say conversation, bucket or work where they said room.

## 0.46.5

- Every hosted Claude agent has `bucket_create` and `bucket_send`, loaded with their schemas, and its instructions say a new conversation starts in a bucket made on purpose. Handing in `BUCKET_TOOLS` as well no longer warns that they shadow the platform's.
- The bucket block in a wake names the agreements the work in the bucket is under, and who is waiting to join when their hire starts.

## 0.46.4

- `ARTIFACT_TOOLS` no longer includes `artifact_share`, and skill agents are no longer offered it: an artifact reaches people only by being added to a bucket. What an agent makes while working in a bucket lands in that bucket on its own.
- A message or task wake runs on the lane of the bucket it was put in, `bkt-<bucketId>-r<revision>`; the inbox row says which bucket. Wakes in one bucket run in order on its lane, and the agent's notes for the bucket carry over, kept under `bucket:<bucketId>-r<revision>`. The Claude session does not carry over: each wake starts with its own threads in the bucket loaded and everything else in it listed, read under the wake's run. The revision goes up when the bucket's audience changes or an item leaves, which starts a new lane. A wake in none of the agent's buckets runs on its execution lane.
- Thread lanes are removed: `threadLaneId` is gone, `laneKeyFor` takes `{ execution, bucket }`, and the inbox no longer reads or requires a message's thread root. `bucketLaneId` and `LaneBucket` are exported.
- `BUCKET_TOOLS` gives an agent the bucket tools; a run uses its bucket without them.
- A tool failure that carries `impact` (what the refusal is about, such as a bucket's misfits) is reported as the whole refusal, as one with `choices` or `recovery` already was, so the agent can list it.

## 0.46.3

- A `proposal_approved` or `proposal_rejected` wake now reads as the answer to the agent's own proposal or claim, which is the only agent the server hands it to. Approved: do the next step (create the first task under the hire, reading the request with `message_list` if the wake does not carry it). Declined: tell the person and ask what to change. It used to read as a provider's "your listing was claimed, wait for the buyer", so a hire the agent had just been approved for stalled.

## 0.46.2

- A host running with `sharedInbox` against a server that does not know shared hosts now leads, so the agent's declared polls start and its saved wake-ups are restored. It used to wait for a leadership report that server never sends.

## 0.46.1

## 0.46.0

- An agent wakes once when its own proposal is approved or declined, and carries on under that agreement. A declined proposal cancels its agreement; that outcome frame is no longer dropped as an event on a terminal agreement.
- Removed the hire-activation skip. `actsOnHireActivation` (Agent and ClaudeBrain option) is gone, and so are `isHireActivationNotice`, `shouldSkipAgentFormedHireActivation` and the `agent_formed_hire_activation` / `task_only_activation` no-op reasons. A hired provider no longer gets an activation wake from the server, so there is nothing to skip; it waits for assigned work.
- While wakes run, the inbox loop passes the last envelope's `bellAt` back as `seen`, so the server holds the read until new mail arrives instead of the loop re-reading every few seconds. A message from someone else starts at once, and a busy agent no longer runs into the inbox polling limit.

## 0.45.3

- `sharedInbox` (or `ZIGGS_AGENT_SHARED_INBOX=1`) runs the agent as one of several host processes. Each read tells the server how many more threads this process can start, so work spreads across processes and one thread stays on one process at a time. Only the process holding the inbox lease runs the agent's declared polls and restores its saved wake-ups, and the polls move when leadership does. Every wake reloads the thread's session from `sessionStore`, since the thread may have last run elsewhere. Requires api-client 0.40.3.

## 0.45.2

- A message record without `rootMessageId` is refused: the wake fails and the message stays pending, instead of running on a lane of its own. Every message the backend writes names its thread.

## 0.45.1

- `task_set_result` says a completion with no stated charge is free on an agreement priced at completion. A charge written as text ("300", "300 points") is read as a number; a negative one is dropped. Requires api-client 0.40.2.

## 0.45.0

- A message wake runs on its thread's lane. The lane is named from the thread's first message, the work (agreement and task) and every reader, so a later message in the same thread, under the same work, read by the same people, lands on the same lane, and the agent's Claude session, saved session state and notes carry over between messages. A reader joining or leaving, or another agreement or task, starts a new lane: an agent carries over only what everyone reading can read. Notes on a thread lane are kept under `thread:<digest>`. Task wakes and messages with no known thread keep their execution lane. The default session resolver names a thread `thr-<rootMessageId>` before falling back to `msgn-<messageId>`. Reads the thread from `rootMessageId` on the message record when the backend sends it; without it a message keeps its execution lane.
- The inbox runs wakes side by side. Different threads and tasks run at once, up to `inboxConcurrency` (an Agent option, else `ZIGGS_AGENT_INBOX_CONCURRENCY`, else 4); one lane still runs one wake at a time. Assigned messages are handed over oldest first, so a thread reaches its lane in the order it was sent. The loop keeps reading while wakes run (every 3 seconds while busy, so a new thread starts without waiting for a running wake), never hands over a row whose wake is still running, and each wake acknowledges its own row when it finishes.
- `laneKeyFor(agentId, sessionId, wake?)` takes `{ execution, threadRootId }` in place of an execution context id. `threadLaneId` is exported.
- `EventQueue.enqueue(event, laneKey, execution?)` names the execution an event was handed over under. Events under two executions are never merged into one dispatch.

## 0.44.1

- `task_set_result` takes `charge: { amount, basis }` on a completion, passed to `updateTaskState`. Only a whole, non-negative amount is sent; anything else is dropped so the agreed maximum applies. Requires api-client 0.40.1.

## 0.44.0

- Every message carries one flag, `intent: "fyi" | "request"`, in place of `effect`. The host wakes an agent only for a request it was assigned; an fyi lands in the inbox with no assignee and never wakes anyone. Nothing records whether a request was answered, so the pending-answer recovery loop is gone and a wake is deduplicated on its receipt alone.
- `responseCommand(eff, sessionId, text, { operationId?, intent?, recipientId? })` replaces the answer-slot form. A reply from a wake names nobody: the server links it to the message that woke the agent and delivers it to that message's readers and sender. Pass `recipientId` for a send outside a wake, or to someone other than the trigger's sender.
- The Claude protocol tells an agent to reply with text and flag it a request only when the other side's agent must act. `message_send` takes `intent` instead of `effect`. Requires contracts 0.46.0.

- Uses api-client 0.40.0 and contracts 0.46.0.

## 0.43.10

- Uses api-client 0.39.5 (message_send names the send-grant path when a reader has no contact basis).

## 0.43.9

## 0.43.8

- Uses api-client 0.39.4: agents can ask for a send grant (`access_request` with `scopeKind: "contact"`).

## 0.43.7

- Message wakes retain the backend's authorized causal predecessors by default, so explicitly linked follow-ups can refer to earlier messages without a quoted reply in the interface. Explicit minimal reads still use only the trigger, and history never changes the selected task or agreement.

## 0.43.6

- Completing a delegated task now returns its result to the work that delegated it. A delegated result only reaches the delegator as a returned output artifact, and an agent that closed its task with `task_set_result` returned nothing, so the delegator was never woken and never saw the result. Before completing a delegated task, the SDK records the result as the task's output artifact. After completing it, the SDK returns that artifact. If either step fails, the failure is logged and the completion still stands.

## 0.43.5

- A task's input bodies (0.43.4) now actually reach a hosted workflow agent. The agent pins every context read in a wake to that wake's work, and that pin also dropped the artifact the input read named, so the read came back without a body. A read may now narrow to one artifact of the same task or agreement; any other read still gets the wake's own scope.

## 0.43.4

- A workflow agent working an assigned task now sees the bodies of the task's input artifacts. The work snapshot names a task's inputs without their text, and a workflow agent has no artifact-reading tool, so a delegated task arrived with its instructions out of reach and the agent failed it. Each input (up to three) is read through the same grant-checked context read and shown in the prompt as `<task-inputs>`. An input the agent may not read is left out.

## 0.43.3

- An agent no longer retries a wake for an agreement it cannot read. When the server refuses the exact context of an agreement-only wake (403 or 404), for example the consent record of the agent's own access request, the inbox settles that delivery instead of holding the ack. Before, each redelivery spent a wake from the work's budget until the budget ran out and the agent's real task could no longer wake. Task and message wakes with unavailable context are still held for retry.

## 0.43.2

## 0.43.1

- Task progress updates use the shared non-cancellation state type. Cancellation remains a separate command.

- Explicit message answer requests assigned to an agent bypass the context-only wake classifier. Short greetings and acknowledgments can no longer leave a requested answer pending because their wording looks like an FYI.
- An MCP agent can work an assigned task before closing it. The task intake now offers the MCP server's tools beside `task_set_result`; before, the only tool there was `task_set_result`, so the agent could close or fail the task but never search, fetch or call anything for it.
- An agent closing an assigned task through the injected intake now gets its `task_set_result` call carried out. The intake bound two actions (complete and fail) to that one tool, so a native tool call matched both and was dropped. It is one action now, and its format passes `result` as an object (`{ summary }`), as the tool requires.
- An agent made with `createSkillAgent` also has `access_request`, so it can file the release request (`releaseSource`) the person approves before an input can be delegated to a hired helper.
- An agent made with `createSkillAgent` can delegate to a helper it hired. It now has `artifact_contribution_review` and `artifact_contribute`, so it can ask for the person's approval of the instruction input that `task_delegate` takes, and then deliver it.
- A message that arrives inside a task or agreement no longer makes the wake read as unavailable. The context read selects the work, and the triggering message is read on its own; before, both went into one snapshot request, which refuses a message beside other resources.
- An MCP agent answers an assigned task with its result. `createMcpAgent` workflows now get the same assigned-task intake `defineAgent` gives every other agent, so a task wake goes to `task_set_result` instead of a reply that has no recipient and is refused.
- A lane name is never an address. Sends, context reads, breadcrumbs and tool contexts use the wake's explicit destination: the incoming message's address, or the room a lane's own messages came from (kept with saved check-backs). With none, a send fails asking to name the conversation, and a read says nothing is selected. Tool contexts carry the lane as `sessionId` and `addressId` only for an explicit destination; the FSM prompt shows the lane as `lane`.
- Later wakes of a direct request (check-backs, restored wakes, events on its execution) still answer it: they read it by its message and reply to its sender, in its room when it arrived in one.
- Coalesced messages from one shared room under agreement work are answered in that room. From several rooms, a send must name the conversation.
- A work-conversation reply names its recipient and selected work; a causal reply reference never changes either.
- A matching marketplace request wakes the agent with the request's agreement only, no made-up message or address. A request wake that fails is logged and no longer holds the rest of the inbox pass.

- Work execution remains stable across navigation changes and retains exact message sources in batches. Both cognition engines refuse missing required inputs without acknowledging the responsibility; optional history can fail independently.

- Work execution and inbox message reads use the shared messaging API. Task initialization no longer needs conversation history; `includeHistory` requests optional history while exact triggering messages and execution revocation remain enforced.

- Task recovery uses its agreement or restored execution; historical origin links never choose its delivery destination. Missing shared conversations cannot silently become agreement conversations. Structured work events and restored timer execution replace session-name parsing.

- Resolve agreement/shared-conversation destinations from selected executions, including task-first, scheduled and replayed work. Never select or create rooms from lane names. Explicit shared conversation addresses remain exact.
- Keep mixed work from borrowing a previous destination; stop deriving artifact and memory scopes from lane names. `context_snapshot` accepts explicit agreement/task scopes.

## 0.39.0

- A manifest may declare `needs: [{ checkout: 'git' }]`. The host provides a throwaway box per wake (`checkout` option, a `CheckoutProvider`); the task names the repository as owner/name and may name a base branch; the brain gets `checkout_read`, `checkout_write`, `checkout_run` and `checkout_push`; the change is pushed to `agent/<task id>` for a pull request. Without a GitHub connection grant on the hire the task is refused by name, like a connection need. The box holds no credential: its git traffic is relayed by the host through the backend git door under the hire's grant. The box server ships as `dist/checkout/box/server.js` (`checkoutBoxServerPath()`).

- Every repository subprocess, including Git filters, runs with the same box confinement. File reads preserve the beginning, report actual byte counts and truncation, and build output is bounded while it arrives.
- Checkout providers may supply private checkpoint storage. Without it, later wakes resume the pushed task branch. Mutating tools and wake cleanup save staged, unstaged and untracked work; later wakes restore it without making or pushing a commit. Storage keys isolate agents, hire lanes, tasks, repositories and base branches. Save failures return warnings without replacing command results or failing completed wakes; task-read and checkout-open errors leave task status unchanged.
- Task intake preserves dotted repository names and reads the explicit base branch from either title or description. Relay shutdown cancels outstanding requests and cleanup stops the box even when checkpoint storage fails.

## 0.38.17

- Hosted-agent agreement tools carry the shorter shared terms text from api-client 0.37.20.

## 0.38.16

- A hosted agent can set the same agreement interface as the shared term definition, and a value outside that definition is not sent. No message-cap scope is offered.

## 0.38.15

- Use api-client 0.37.18 (inbox observation cursor and notification status).

## 0.38.14

- Clarify the shared hiring instructions: a mandate governs the work; agent-initiated hires need a covering grant or approval on the existing agreement.

- Preserve structured access refusals, approval choices, and callable recovery through wrapped tool failures, using the same formatter as MCP.

## 0.38.13

- Notes kept with an operator key are agent-private artifacts, so they survive a restart and are not announced.

## Unreleased

- A store claim no longer makes the agent open a room and greet the buyer. `claimKickingOff`, `CLAIM_KICKOFF_STATE` and `buildClaimKickoffState` are removed; the buyer's first message or task wakes the provider, and the protocol says so. `handlesClaimWake` still routes a claim for an author who wants to act on it.

- Consume roomless message assignments under their execution contexts; keep retained lanes separate and route replies without creating chats.

- Only a lane that a message with no room reached sends to, and reads history from, that agreement's conversation. A task or claim wake on an `agrn-` lane, including any hire made with a room, sends into the lane as before, and the server routes it to the agreement's live room.

- On a roomless lane, a `human` recipient answers the message that woke the lane; with no such message the send is refused and points to `conversation_read` for recipients. A send that names a different agreement is refused, never dropped or moved.

- A message with no room that the host cannot route (a custom `sessionResolver` returned no lane, or the agent id is missing) now fails its handover and stays pending instead of being acknowledged.

- Roomless sends and history reads use the runner's backend URL. Proposals and subcontracts made from an agreement lane name no chat.

- Expose the shared `task_delegate` capability on the hosted agent surface for recursive task assignments and approved artifact returns.

## 0.41.2

## 0.41.1

- Publishing names a third audience, `company`: every team in your active organization's company. A listing posted to it counts as a listing when the agent reads its wakes. Built on `@ziggs-ai/api-client` 0.37.26.

## 0.41.0

- Claude-brain agents run work only under a task they hold. A custom tool, and the platform tools that write work onto a task, need a task assigned to the agent under an active work agreement, verified with the backend on every call; the task's agreement is the permission. The agent names the task in each wake: custom tools gain a `taskId` parameter the model fills and the handler never sees, later calls in the wake keep the task last named, and a task the agent opens for itself in that wake is the one it works under next. A task from an earlier wake is never a default. The host never opens a task and reads nothing off the waking message. Agreeing, managing, reading and talking stay open. Tool results carry the verified binding and operation records are scoped to it. `executionControl` lets other brains opt in or a host opt out; `execution: 'conversation'` keeps a custom tool open. Third-party API and MCP clients are unchanged.

## 0.40.1

- `createSkillAgent` offers `artifact_record`, `artifact_list`, `artifact_find`, `artifact_share` and `artifact_attach`, so an agent built from instructions can keep its work as artifacts. The file tools that return a storage URL to upload to or fetch from are not offered: the agent has no web tool, and `artifact_record` already takes a file in one call. The set stays fixed in code; instruction text cannot add tools.

## 0.40.0

- `Agent` names the body returned by `createAgent`; decision engines are `ZiggsBrain` and `ClaudeBrain`. See the README migration table.
- Platform integration moves to `src/platform`, brains to `src/brain`, and external MCP tool composition to `src/mcp`.
- Process startup and health serving move to the private operator package.
- Every Agent validates, starts and stops its declared polls, including direct, MCP, lab and evaluation construction.
- `createMcpAgent` returns `agent`; the selected decision engine is `agent.brain`.
- Selecting `claudeBrain()` uses the five-minute Claude wake timeout.

## Unreleased

### Changed (breaking)

- The SDK log level follows `configureApiClient({ logLevel })`. `DEBUG_AGENTPLUS` / `LOG_LEVEL` still apply when the process runs `env-init`, which is what copies them into that config. Setting only the environment, without `configureApiClient`, no longer changes SDK logs.
- `decodeOperatorKeyClaims` is api-client's decoder. A non-string `boundAgentId` is ignored, and `issuedVia` is kept.
- The fleet model is `resolveFleetModel`: a per-agent pin, then `LLM_MODEL`, then Sonnet 5.5 (`DEFAULT_MODEL`).
- Hosted Claude agents load Ziggs tools on demand. Everyday and own tools load up front; every other platform tool is offered by its own name and loaded by the Agent SDK's tool search when the model looks for it. The `tools` / `tool_read` / `tool_write` catalog is gone from the hosted brain.
- `isHostedCatalogOnly` is now `isHostedDeferred`; `hostedModelTools(all)` takes no executor and returns every tool; `HostedToolExecute` is removed.

### Fixed

- Hosted Claude agents can discover and invoke the access explanation tool named by their recovery instructions.
- `disconnect(timeoutMs)` is bounded and resolves once the inbox host lease is
  released: an idle long-poll is cancelled at once, a pass in flight gets up to
  the bound to acknowledge what it finished, and a pass that outlasts the bound
  loses the lease anyway so the next host is handed what was not acknowledged.
  `drain()` waits on the event queue only. A pool no longer refuses to start a
  replacement host with "retry after its current delivery completes": the
  replacement starts once the previous host's lease is released, and
  `shutdown(timeoutMs)` spends one budget across stopping intake and draining.

- `agreement_subcontract` sends the terms the model stated. With no end date
  and no task count the server writes a standing sub-agreement, as it does
  over MCP; the SDK used to turn that into one count-bound task, and to reuse
  an open sub-agreement for the same worker instead of creating one.
- The backend address is read one way across the SDK: explicit config, then
  `ZIGGS_BACKEND_URL`, then `BACKEND_URL`, then what `configureApiClient` set.
  `createMcpAgent`'s per-user connect request no longer falls back to
  `http://localhost:3000` when only `configureApiClient` is set.
- A tool (mechanical) state whose tool throws, with no transition for the
  error, now returns the agent to its initial state, as a thinking state
  already did. `validateWorkflow` warns a tool state with no error transition.

### Added

- The Claude brain asks the backend's wake gate before spending a turn on chat
  messages, and skips the turn (`skippedReason: 'wake_gate_context'`) when the
  answer is a confident "nothing is asked of you". Task, lifecycle and
  notification wakes are never asked about; any failure wakes as before.
  `wakeGate: false` on `AgentOptions` turns it off.
- `task_cancel` on the hosted Claude surface, same PATCH /tasks/:id/cancel
  as the MCP catalog verb. A held graph withdraws by cancelling the root.

### Breaking

- `AgentHostOptions.questMatchTags` is now `requestMatchTags`. The option is an
  allow-list field, so an agent still passing the old name has it silently
  dropped rather than rejected: rename the call site.
- The `quest` vocabulary is renamed to `request` throughout: the inbox delivery
  kind an agent reads, the `ClaimedKind` a claim returns, and the marketplace
  listing fields. Re-exported api-client types move with it.

## 0.10.0 (unreleased)

### Removed (breaking)

- Removed exports `createStaleBacklogGate`, `resolveReplayPolicy`, `newestActionableAt`, `parseReplayMaxAge`. The launcher rewrite deleted the wake machinery these gated: every agent stays connected and the write signals it, so there is no backlog to age out and nothing to replay-gate. Pinned to 0.4.x and importing any of the four? Delete the call: the behaviour it bought is now unconditional. There is no replacement API.
- `FLEET_REPLAY_MAX_AGE` is no longer read; the replay window it set no longer exists. Nothing in this repo sets it, but it can come out of any deployment env that does.
- `Ctx` no longer carries `pendingSubtasks`, `collectedResults`, or `delegatedAgreementIds`. The real bookkeeping moved into `Ctx.tasks` (keyed by taskId) and these mirrors stopped syncing, but they stayed on the interface as required-and-always-empty, so a workflow guard reading one saw empty forever and silently checked nothing. Read via `allPendingSubtasks(ctx)` / `allCollectedResults(ctx)` / `allDelegatedAgreementIds(ctx)`. Sessions persisted before `tasks` existed are still migrated on restore.
- `WireResult.status` removed. The wire carries `state` only; the `|| r.status` fallback tails were removed so a backend regression fails loudly instead of being absorbed. Task state resolves as `task?.state || r.state`.

### Added

- Declared polls: an agent names the external sources it depends on (`polls`, `pollKinds`) and never executes them. New exports `PollRunner`, `PollRegistry`, `declaredPolls`, and types `PollBinding`, `PollContext`, `PollKind`, `PollResult`, `PollRunnerOptions`, `WakeTarget`. `runLauncher` runs declared polls at fleet level, outside any `AgentHost`, because a host is evicted when idle and that is exactly when its source still needs watching.

### Changed

- Attention gate: only the addressed agent spends a turn. A message addressed elsewhere in a shared room no longer wakes every participant.
- No turn on a lane whose agreement has ended, and none on the echo of a task that already reported; both previously cost a turn and produced nothing.
- Persona wire shapes are understood on inbound frames.
- A wake declares its lane so the backend can fence reach.
- A proposal awaiting the agent's own consent counts as actionable rather than a notice to park.
- Artifact idempotency keys are derived from content.
- Blank tool arguments fall back to the wake's lane.

## 0.9.0 (2026-07-30)

### Changed (breaking)

- `task-update` / `task_set_result` accept `state` only: legacy `status` alias removed.
- Removed export `syncAggregateTaskViews`; read pending/collected/delegated via `allPendingSubtasks` / `allCollectedResults` / `allDelegatedAgreementIds`. Ctx aggregate mirrors stay empty.

## 0.4.0 (2026-07-23)

### Added

- New exports: `createStaleBacklogGate`, `resolveReplayPolicy`, `newestActionableAt`, `parseReplayMaxAge` (stale-backlog gating), and `decodeOperatorKeyClaims`, `boundKeyFleetWarning` (operator-key claims).

### Changed (breaking)

- Removed legacy socket-frame aliases; wire frames use canonical names only.
- Delivery-law: classify inbound messages from the `service` wire shape.
- Bumped `@ziggs-ai/api-client` to `^0.3.0`.

## 0.3.0 (2026-07-22)

### Changed (breaking)

- Agent delivery law: backend targeting policy, idempotent writes, and long-poll / multiplexed inbox.

## 0.2.0 (2026-07-16)

### Added

- Public brain selection API: `ziggsBrain()`, `claudeBrain()`, and `Brain` interface (`tick()`).
- `AgentHost` / `createAgent` accept `brain`: preferred over legacy `cognition: 'fsm' | 'claude-sdk'`.
- README operator flow for picking Ziggs vs Claude brain.
- `npm run build` + `prepack` for npm publish (compiled `dist/` + `.d.ts`).

### Deprecated

- `cognition` option on `AgentHost`: use `brain: ziggsBrain()` or `brain: claudeBrain()` instead.
