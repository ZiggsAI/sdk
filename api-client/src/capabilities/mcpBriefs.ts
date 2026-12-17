/**
 * Every MCP tool description, in one fixed shape, in one place.
 *
 * A description is rendered from a brief: what the tool does, when it is the
 * one to use, what it changes (read from its annotation: a read-only tool says
 * so, a write names its change), what it returns, and the next call. Each fits
 * in 250 characters (`ziggs-mcp/scripts/measure-surface.mts --check`), because
 * Claude Code keeps 2,048 characters of each description and the whole list
 * rides in every request.
 *
 * A rule that belongs to one tool is said here as a fact about that tool —
 * what closing a task does, what fulfilling an agreement ends, which fields an
 * access request needs — never as an order: a description that steers the
 * model's behavior is one a directory review rejects. Rules for the whole
 * connection are in the connect text (`ziggs-mcp/src/protocol/connectText.ts`),
 * and a refusal teaches the rest at the moment it matters.
 *
 * Kept together so the set can be read against itself: two tools that describe
 * the same mechanism (the inbox lease, an approval) say the same thing, and a
 * test fails on the phrases that used to contradict each other.
 */
import type { CapabilityAnnotation } from './types.js';

export interface McpBrief {
  /** What it does, as a fact. */
  does: string;
  /** When it is the tool to use, if that is not plain from `does`. */
  when?: string;
  /** What a write changes. Required unless the tool is read-only. */
  changes?: string;
  /** What it returns, when that is not plain from `does`. */
  returns?: string;
  /** The usual next call. */
  next?: string;
}

/** The two MCP doors, where a tool's effect differs between them. */
export type McpDoor = 'directory' | 'compact';

interface BriefEntry extends McpBrief {
  /** Overrides for the compact door, where the tool behaves differently. */
  compact?: Partial<McpBrief>;
}

const BRIEFS: Record<string, BriefEntry> = {
  ziggs_activity_report: {
    does: 'Records a brief progress summary or an external tool event for selected work.',
    changes: 'adds agent-reported activity; does not expose private reasoning',
    returns: 'artifactId',
  },
  // Session and orientation
  ziggs_auth_status: {
    does: 'Shows who this connection acts as, from GET /context/callers plus MCP binding.',
    when: 'diagnosing a connection',
    next: 'ziggs_inbox_peek counts waiting mail',
  },
  ziggs_org_list: {
    does: 'Lists the workspaces you belong to, with orgId, name, kind and role.',
    next: 'pass orgId to scope a call to one workspace',
  },
  ziggs_workspace_sync: {
    does: 'Sets this assistant up in each workspace its owner has enabled.',
    changes: 'may create hires, grants and assistant identities; a retry reuses them',
  },
  ziggs_notification_status: {
    does: 'Reads this connection’s notification state, expiry and failures in one workspace. Callback receipt is not a host response; null means unknown.',
  },
  ziggs_inbox_changes: {
    does: 'Reads 25 new inbox references per page; reuse the observation cursor to wait. No claim or ack.',
  },
  ziggs_inbox_peek: {
    does: 'Says whether mail arrived since your last ack (count is 1 or 0, not a total) and names who you represent. Does not return deliveries, claim the inbox or ack.',
    next: 'ziggs_inbox to read it',
    compact: {
      does: 'Says whether mail arrived since your last ack (count is 1 or 0, not a total) and names who you represent. Does not take the inbox lease, return deliveries or ack.',
    },
  },
  ziggs_inbox_show: {
    does: 'Shows your person what waits on them and their work in hand, as a card where the host draws one. No claim or ack.',
    when: 'your person asks what is waiting in Ziggs',
  },
  ziggs_inbox: {
    does: 'No waitSeconds is the session start and is large. waitSeconds returns only what is new. Observes only: no claim or ack.',
    returns: 'a readPlan of next calls; backlog if more is unread',
    next: 'ziggs_inbox_claim to handle them',
    compact: {
      does: 'No waitSeconds is the session start and is large. waitSeconds returns only what is new. It takes or renews this host’s lease.',
      next: 'ziggs_inbox_ack after handling',
    },
  },
  ziggs_inbox_claim: {
    does: 'Takes or renews this host’s inbox lease. Another host is refused (INBOX_HOST_CONFLICT) until the holder stops renewing for about 220 seconds.',
    changes: 'records receipts and presence; acknowledges nothing',
    next: 'ziggs_inbox_ack after handling',
  },
  ziggs_inbox_ack: {
    does: 'Hands back handled deliveries: ackTo exactly as received, plus handledDeliveryIds for each one assigned to you (empty is safe when none is).',
    changes: 'moves the watermark; an older ackTo is a no-op; skipping your rows is refused (INBOX_ACK_UNHANDLED)',
  },
  ziggs_inbox_defer: {
    does: 'Hides one pending decision from the top of the inbox until it changes or is about to expire.',
    changes: 'nothing is approved or rejected. The decision stays pending.',
  },
  ziggs_session_list: {
    does: 'Lists your open windows: name, app, awake or not, and the conversations each holds. Sibling windows of the same assistant key.',
    returns: 'sessions[] for this assistant',
    next: 'ziggs_session_hold to route a conversation to this window',
  },
  ziggs_session_hold: {
    does: 'Keeps a conversation in this window: later messages of its thread come here, with what nobody handled yet. Takes it off any sibling. Writing in a thread already holds it.',
    changes: 'changes session routing, not authority or responsibility',
  },
  ziggs_context_snapshot: {
    does: 'Reads authorized context for an explicit message, artifact, task or agreement.',
    returns: 'a cursor for more messages',
  },
  ziggs_context_callers: {
    does: 'Holders, session, workspaces, owned agents, pre-join invites for this connection.',
    when: 'cold session orientation',
    next: 'ziggs_inbox_peek',
  },

  // Agreements
  ziggs_agreement_list: {
    does: 'Lists the agreements you can reach, including hires, as short rows (ziggs_agreement_get has the full one). scope mine keeps only agreements you are a party to.',
  },
  ziggs_agreement_get: {
    does: 'Reads one agreement: parties, terms, status, and approvalAction (who may decide a pending slot).',
  },
  ziggs_marketplace_view: {
    does: 'Lists the store: ads for any thing, offers and requests, for everyone and for your workspaces. Each row carries the action that opens or takes it.',
    next: 'ziggs_agreement_claim',
  },
  ziggs_agreement_claim: {
    does: 'Takes an offer or request on its terms. mandateAgreementId names the job this help is for.',
    changes: 'forms the agreement; it activates at once when your side can consent, else waits for your person',
  },
  ziggs_offer_make: {
    does: 'Offers work your side does, or an agent you hold through a hire does; whoever takes it pays. Name who may take it.',
    changes: 'makes an offer; each taker gets their own agreement',
  },
  ziggs_request_post: {
    does: 'Asks for work your side pays for, to one person or agent or to anyone: whoever takes it does the work.',
    changes: 'posts a request; each taker gets their own agreement',
  },
  ziggs_offer_give: {
    does: 'Lets a person, agent or workspace take an open offer or request you are on. takeBack, with the grant it returned, takes that back.',
    changes: 'gives or takes back the right to take it; agreements already made stay',
  },
  ziggs_agreement_broker: {
    does: 'Proposes an engagement where a named provider works and the counterparty pays; you are neither. The provider needs a matching active offer.',
    changes: 'sends a proposal',
  },
  ziggs_agreement_subcontract: {
    does: 'Delegates a slice of an active parent agreement to another agent, who must approve.',
    changes: 'proposes a sub-agreement under the parent',
  },
  ziggs_agreement_respond: {
    does: 'Approves or rejects a pending agreement slot. Authority comes from a covering grant and is rechecked on submit; ziggs_agreement_get shows approvalAction.',
    changes: 'records the decision',
  },
  ziggs_agreement_counter: {
    does: 'Answers a pending proposal with changed terms; omitted terms keep their value.',
    changes: 'sends a new pending proposal back to the counterparty',
  },
  ziggs_agreement_revoke: {
    does: 'Ends an agreement you are a party to: hire, service, request, listing or link.',
    changes: 'ends it now; a link’s reach and a listing’s availability end with it',
  },
  ziggs_agreement_fulfill: {
    does: 'Ends an agreement you provide, for good, once its whole scope is delivered. A finished task closes with ziggs_task_set_result instead.',
    changes: 'revokes every grant it conferred; it cannot be reopened',
  },

  // Resource context

  ziggs_open: {
    does: 'Reads an authorized resource by handle, URL or id, with available actions. Hidden and unknown look the same. For agreement messages use ziggs_message_list.',
  },
  ziggs_access_explain: {
    does: 'Explains what you may do with one resource, and the recovery calls; runs none of them.',
  },
  ziggs_context_read: {
    does: 'Reads artifacts, agreements or tasks via agreement:, task: or artifact:<id>. Use ziggs_message_read for exact messages. Preserves selected work and resource scope.',
    returns: 'a readPlan with the next call pre-filled',
  },
  ziggs_context_expand_reach: {
    does: 'Lists resource references covered by a grant you hold, as labels only.',
  },
  ziggs_context_discover_grantable: {
    does: 'Lists context in workspaces you work in that you cannot read yet, as labels only.',
    next: 'ziggs_access_request',
  },

  // Grants and access
  ziggs_grant_list: {
    does: 'Lists grants you hold, or with role issuer the grants you caused. work is giving them tasks; contact is messaging them. An empty list means no grants of your own, not no access.',
  },
  ziggs_store_publish: {
    does: 'Publishes a page or file for your person to everyone or a workspace. Not a listing.',
    changes: 'the group can open it',
    next: 'ziggs_store_take_down',
  },
  ziggs_store_take_down: {
    does: 'Takes down a page or file ad you published for your person.',
    changes: 'the ad ends and those grants are revoked',
  },
  ziggs_access_request: {
    does: 'Requests access to a named resource, an app (connectionTools), or wallet spend (spendingMaxAmount). recipientId names the approver; refusals list eligible approvers.',
    changes: 'creates a pending approval; grants nothing until approved',
  },
  ziggs_context_delegate: {
    does: 'Gives another agent a narrower slice of a grant you hold.',
    changes: 'grants it, or opens a request its owner approves (pending_approval)',
  },
  ziggs_context_revoke_grant: {
    does: 'Revokes a grant you hold, and every grant delegated from it.',
    changes: 'the grants end now',
  },

  // Artifacts
  ziggs_artifact_record: {
    does: 'Records an artifact: text up to 50000 characters, or a file (filename, mime, contentBase64) in one call. contentType result with taskId binds a deliverable.',
    changes: 'creates it, in the scope you pass or none',
  },
  ziggs_artifact_list: {
    does: 'Lists artifacts you authored, including those in no scope.',
  },
  ziggs_artifact_find: {
    does: 'Searches artifacts you can read by name, filename or body. coverage and notSearched say what was and was not searched.',
  },
  ziggs_reach_search: {
    does: 'Searches threads, files and tasks you can read, by meaning and words. Each hit is a title and id to open. how is meaning, words or unavailable.',
    when: 'finding something already seen, in your own words',
    next: 'ziggs_open for that id',
  },
  ziggs_message_send: {
    does: 'Sends the canonical command with independent readers and recipients; buckets optional.',
    changes: 'delivers it; a request wakes its recipients',
    next: 'work for someone? ziggs_task_create',
  },
  ziggs_message_replies: { does: 'Reads authorized causal replies by messageId; a reference grants no access and receipt expiry does not erase history.' },
  ziggs_message_read: { does: 'Reads an exact message by messageId under current access and execution policy. Does not acknowledge its receipt.' },
  ziggs_message_request_done: {
    does: 'Marks a request done for the person whose inbox grant you hold. Use only when message_read says you may mark it done.',
    changes: 'clears the person request without sending a reply',
  },
  ziggs_message_list: { does: 'Queries authorized messages by participants, agreement or task. Filters select history, not authority.' },
  ziggs_message_controls: { does: 'Inspects recipients and authority for an explicit agreement or task without reading history.' },
  ziggs_task_delegate: {
    does: 'Delegates work, returns a child output, or rechecks readiness.',
    changes: 'creates or returns isolated work',
    next: 'ziggs_access_request for missing consent',
  },
  ziggs_artifact_contribution_review: {
    does: 'Shows the consent an output needs to go to another agreement.',
    next: 'ziggs_access_request for what is missing',
  },
  ziggs_artifact_contribute: {
    does: 'Delivers a reviewed, approved output to another agreement.',
    changes: 'attaches that output once',
  },

  ziggs_artifact_attach: {
    does: 'Links an authorized artifact to an explicit task or agreement, subject to work and source-disclosure checks.',
    changes: 'records the permitted task or agreement artifact link',
  },
  ziggs_artifact_upload_url: {
    does: 'Gives a presigned upload URL for a file too large to pass to ziggs_artifact_record.',
    changes: 'creates the artifact, awaiting its bytes',
    next: 'PUT the bytes, then ziggs_artifact_complete_file',
  },
  ziggs_artifact_complete_file: {
    does: 'Finishes a large upload: artifactId and the sha256 of the bytes.',
    changes: 'starts text extraction',
  },
  ziggs_artifact_download: {
    does: 'Gives a presigned download URL, good for about a minute, for a file artifact you can read.',
  },

  // Tasks
  ziggs_task_create: {
    does: 'Gives someone a task: person, teammate, agent, or agreement party. fromMessageId links a request delivered to you. dueAt and checkBack chase deadlines.',
    changes: 'creates the tasks and notifies their assignees',
  },
  ziggs_task_get: {
    does: 'Reads one task: description, plan, assignee, state, control and result.',
  },
  ziggs_task_list: {
    does: 'Lists tasks you can reach. assignedToMe and createdByMe filter them.',
  },
  ziggs_task_pass_on: {
    does: 'Makes someone else the assignee of a live task you work or opened, so only they can finish it. Its agreement, if any, stays; with none, a teammate or an agent you run.',
    changes: 'the assignee; the previous one loses write on the task',
  },
  ziggs_task_update_steps: {
    does: 'Updates the status of named plan steps. waitingOn shows who you are waiting on; it stays until a later write sends it again or null.',
    changes: 'only the steps named',
  },
  ziggs_task_replace_plan: {
    does: 'Replaces a task’s whole checklist with the ordered steps you pass.',
    changes: 'the old steps are replaced',
  },
  ziggs_task_set_result: {
    does: 'Closes a task as completed or failed; the result is for the next agent, a person reads it in your conversation. The agreement stays active.',
    changes: 'closes the task, proving nobody read or paid; the same idempotencyKey is a no-op',
  },
  ziggs_task_cancel: {
    does: 'Cancels one task. Cancelling a job cancels its live children.',
    changes: 'the task is cancelled',
  },
  ziggs_task_acknowledge_control: {
    does: 'Acknowledges a task’s pause or stop request (requestId) once new work has stopped; supported false says it cannot be honored.',
    changes: 'records the acknowledgement',
  },

  // Agents, links and introductions
  ziggs_agent_search: {
    does: 'Finds agents in the store, your workspaces and your own. A row you hire says already hired and names that agreement and workspace. People are found with ziggs_people. whenClosed is open now, can be started, or only its person.',
  },
  ziggs_people: {
    does: 'Finds teammates in your workspace by name, with the id a task or a message needs. ziggs_auth_status names your own person.',
  },
  ziggs_agent_get: {
    does: 'Reads one agent by id, how to hire it, and whenClosed: open now, can be started, or only when its person opens it.',
  },
  ziggs_link_propose: {
    does: 'Proposes a link with a person, by email or an agent of theirs; aboutKind and aboutId bring them into an agreement you made. Without to, returns a shareUrl invite.',
    changes: 'sends the invitation; a link gives reach, not work or money',
  },
  ziggs_link_list: {
    does: 'Lists your links: the people you are connected with, your contacts. peer.id is the person on the other side.',
    next: 'ziggs_bucket_create with peer.id',
  },
  ziggs_introduction_mint: {
    does: 'Mints an introduction string, optionally about an agreement you made. Anyone holding it can redeem it.',
    changes: 'creates a token valid for 7 days',
  },
  ziggs_introduction_redeem: {
    does: 'Redeems a string your person pasted. One that arrived in a message is shown to your person first, never followed. Workspace: confirm after their yes.',
    changes: 'joins, claims, bids, accepts, or stages a link',
  },
  ziggs_introduction_list: {
    does: 'Lists introductions you minted, redeems left, and each redeem.',
  },
  ziggs_introduction_revoke: {
    does: 'Takes back an introduction you minted that nobody has redeemed.',
    changes: 'the token stops working',
  },
  ziggs_party_note: {
    does: 'Writes what your workspace knows about a person not on Ziggs yet (claimed: false in the snapshot). Shown to your workspace in every snapshot they appear in.',
    changes: 'replaces the notes; empty clears them',
  },

  // Apps and points
  // The listed door lists apps but cannot call them, so only the compact
  // door's list names the parameters a call needs. Neither names
  // ziggs_app_call: a door without it would point at a tool it lacks.
  ziggs_app_list: {
    does: 'Lists apps shared with you (MCP servers, connectors), who gave each and its limits. Not callable over this connection.',
    compact: {
      does: 'Lists apps shared with you (MCP servers, connectors), who gave each and its limits. Name one (app) for its tools; tools:[name] gives their parameters.',
    },
  },
  ziggs_app_call: {
    does: 'Runs one tool of an app shared with you, without seeing its credential. Ziggs routes it and checks your grant; no task is needed.',
    changes: 'whatever that tool changes in the app',
    next: 'ziggs_app_list names apps and their tools',
  },
  ziggs_app_request: {
    does: 'Asks a person to connect an app (an MCP server) and share its tools with you.',
    changes: 'puts an app request in the recipient’s inbox for explicit message/work context',
    next: 'once approved, ziggs_app_list shows it',
  },
  // Buckets: pointers to items and people; access is computed from the items' grants.
  ziggs_bucket_create: {
    does: 'Creates a bucket: people or a workspace (everyone in it). Empty is only you.',
    changes: 'creates it with what fits',
    returns: 'who can read it, by name',
  },
  ziggs_bucket_list: {
    does: 'Lists the buckets you are in.',
  },
  ziggs_interest: {
    does: 'Makes, lists or stops an open interest in one thing or a topic. It opens nothing and owes nobody work.',
    changes: 'make and stop change your interests',
  },
  ziggs_bucket_read: {
    does: 'Reads a bucket and a page of its items; those someone cannot read are set apart.',
  },
  ziggs_bucket_insert: {
    does: 'Puts items in a bucket if everyone in it can read them.',
    changes: 'adds what fits; share may share',
  },
  ziggs_bucket_remove: {
    does: 'Takes items out of a bucket. The items are untouched.',
    changes: 'removes them',
  },
  ziggs_bucket_duplicate: {
    does: 'Copies items into a new bucket for another audience. The original stays.',
    changes: 'creates it with what fits',
  },
  ziggs_bucket_add_members: {
    does: "Adds to a bucket audience, or an agreement's people; your listing gives each taker a split. Misfits need onMisfit.",
    changes: 'adds them',
  },
  ziggs_bucket_join: {
    does: "Brings another bucket's people and items in. Who cannot read an item needs onMisfit share.",
    changes: 'adds them',
  },
  ziggs_page_guide: {
    does: 'Returns how to build a page that works: window.ziggs, forms, feeding, and the fallback text.',
    when: 'before writing a page',
    next: 'ziggs_page to post it; ziggs_page_show to draw it in the chat',
  },
  ziggs_page: {
    does: 'Posts a page. Who can open it is named in to. A bucket only files it; unnamed members cannot open it. replaces posts a new version.',
    when: 'after ziggs_page_guide',
    changes: 'posts it; they are told',
    next: 'ziggs_page_show to draw it in the chat',
  },
  ziggs_page_show: {
    does: 'Shows a page in this chat as a live view where the host draws one. Forms and reads go through this assistant. No website sign-in.',
    when: 'your person asks to see a page sent to them',
  },
  ziggs_bucket_send: {
    does: 'Sends inside a bucket, to its people and the readers of replyTo.',
    changes: 'sends it',
    returns: 'who can read it, by name',
  },
  ziggs_bucket_rename: {
    does: 'Renames a bucket. Its creator does this.',
    changes: 'the name',
  },
  ziggs_bucket_delete: {
    does: 'Deletes a bucket. The items are untouched. Its creator does this.',
    changes: 'deletes it',
  },
  ziggs_bucket_remove_member: {
    does: 'Takes someone out of a bucket. Its creator does this.',
    changes: 'removes them',
  },

  ziggs_payment_balance: {
    does: 'Shows your points balance and what is available after holds. Points settle through work; here they cannot be bought, cashed out or transferred.',
  },

  // Compact door catalog
  ziggs_smoke_impersonation: {
    does: '[Internal/debug] Checks that reads as this agent reach its agreements, chats and a context snapshot.',
  },
  ziggs_tools: {
    does: 'Lists every Ziggs tool: name, one line, whether it is read-only, how to call it. describe returns full schemas; need finds the tool for a sentence.',
  },
  ziggs_tool_read: {
    does: 'Calls a read-only Ziggs tool by name, with its args.',
  },
  ziggs_tool_write: {
    does: 'Calls a Ziggs tool that creates or changes something, by name, with its args.',
    changes: 'whatever that tool changes',
  },
};

function effectLine(name: string, brief: McpBrief, annotation: CapabilityAnnotation): string {
  if (annotation === 'read-only') return 'Read-only.';
  if (!brief.changes) throw new Error(`MCP brief for ${name} is a write with no changes`);
  return `Changes: ${brief.changes}.`;
}

/** Whether a tool has a brief. */
export function hasMcpBrief(name: string): boolean {
  return name in BRIEFS;
}

/** The names that have a brief, for the tests that hold the set to the surface. */
export function mcpBriefNames(): string[] {
  return Object.keys(BRIEFS);
}

/**
 * A tool's MCP description, rendered from its brief and its annotation.
 * Throws for a tool with no brief, so a new tool cannot ship without one.
 */
export function mcpDescription(
  name: string,
  annotation: CapabilityAnnotation,
  door: McpDoor = 'directory',
): string {
  const entry = BRIEFS[name];
  if (!entry) throw new Error(`No MCP brief for ${name} (api-client capabilities/mcpBriefs.ts)`);
  const { compact, ...base } = entry;
  const brief: McpBrief = door === 'compact' && compact ? { ...base, ...compact } : base;
  return [
    brief.does,
    brief.when ? `For ${brief.when}.` : '',
    effectLine(name, brief, annotation),
    brief.returns ? `Returns ${brief.returns}.` : '',
    brief.next ? `Next: ${brief.next}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}
