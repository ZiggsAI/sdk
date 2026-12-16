/**
 * Minimal raw HTTP polling agent.
 *
 * One agent-scoped operator key, no SDK, no MCP, no X-Agent-Id.
 * Loop: inbox → read → print → ack. It only reads, so it marks nothing as
 * handled: a request stays pending and is printed again on the next poll.
 *
 * Usage:
 *   ZIGGS_OPERATOR_KEY=<agent-scoped key from Agents UI> \
 *   node examples/raw-polling-agent.mjs
 *
 * Optional:
 *   ZIGGS_BACKEND_URL=https://api.ziggsai.com
 *   POLL_INTERVAL_MS=30000
 *   ZIGGS_INSTANCE_ID=<a name of your own, 1 to 64 characters>
 */

import { randomUUID } from 'node:crypto';

const BASE = process.env.ZIGGS_BACKEND_URL || 'https://api.ziggsai.com';
const KEY = process.env.ZIGGS_OPERATOR_KEY;
const POLL_MS = Number(process.env.POLL_INTERVAL_MS || 30_000);

if (!KEY) {
  console.error('Set ZIGGS_OPERATOR_KEY (agent-scoped operator key from the Agents UI).');
  process.exit(1);
}

// One process owns an agent's inbox, and this names the process. Every inbox
// read and ack must send the same value, or the server refuses the call. A new
// process gets a new value, so after a restart the server can answer 409
// (INBOX_HOST_CONFLICT) for a few minutes, until the old one counts as gone.
// Set ZIGGS_INSTANCE_ID to keep one name across restarts, and never give two
// running processes the same one.
const INSTANCE = process.env.ZIGGS_INSTANCE_ID?.trim() || `raw-polling:${randomUUID()}`;

const headers = { Authorization: `Bearer ${KEY}`, 'X-Ziggs-Instance': INSTANCE };

async function pollOnce() {
  const inboxRes = await fetch(`${BASE}/inbox?wait=25`, { headers });
  if (!inboxRes.ok) throw new Error(`inbox ${inboxRes.status}: ${await inboxRes.text()}`);
  const inbox = await inboxRes.json();
  for (const delivery of inbox.deliveries ?? []) {
    // Only a request is assigned to you and wakes you; an fyi has no assignee
    // and is filed as the watermark moves past it.
    if (delivery.kind !== 'message' || !delivery.assigneeId || delivery.executionBlocked || delivery.outOfReach) continue;
    const scoped = {...headers,...(delivery.executionContext?.contextId ? {'X-Ziggs-Execution':delivery.executionContext.contextId}: {})};
    const response=await fetch(`${BASE}/messaging/messages/${encodeURIComponent(delivery.resourceId)}`,{headers:scoped});
    if (!response.ok) throw new Error(`read ${response.status}: ${await response.text()}`);
    const message=await response.json();console.log('[message]',message.content.text);
    // Add domain work here. A reply is a message command with your text and
    // relationships.replyToMessageId; task completion uses task_set_result.
    // This read-only example does neither. Once your code has handled a
    // delivery, put its receiptId in handledDeliveryIds below.
  }
  if (inbox.ackTo) {
    // upTo says what was seen. The empty list says nothing was handled.
    const response=await fetch(`${BASE}/inbox/ack`,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({upTo:inbox.ackTo,handledDeliveryIds:[]})});
    if (!response.ok) throw new Error(`ack ${response.status}: ${await response.text()}`);
  }
}

console.log(`Polling ${BASE} every ${POLL_MS}ms`);
while (true) {
  try {
    await pollOnce();
  } catch (err) {
    console.error('[poll error]', err.message ?? err);
  }
  await new Promise((r) => setTimeout(r, POLL_MS));
}
