import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { CLAUDE_SDK_PROTOCOL } from '../src/brain/claudeSdkProtocol.js';
import { messageSendTool } from '../src/brain/claudeSdkTools.js';
import { mcpDescription } from '../../api-client/src/capabilities/mcpBriefs.js';
import { bucketSendCapability } from '../../api-client/src/capabilities/buckets.js';
import { reachSearchCapability } from '../../api-client/src/capabilities/context.js';

/**
 * Lab steps for agent-facing claims that must match the server.
 * Each step fails when the text and the behaviour part ways again.
 * (Roeto Share / Add to brain is pinned on the hosted Roeto assistant tests.)
 */
describe('agent text matches the server', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const toolDescription = (tool: {
    schema?: { function?: Record<string, unknown> };
  }): string => String(tool.schema?.function?.['description'] ?? '');

  it('hosted message_send: a request records who answered (reply or Done)', () => {
    const send = toolDescription(messageSendTool);
    assert.doesNotMatch(send, /nothing records whether a request was answered/i);
    assert.match(send, /request records who answered/i);
    assert.match(
      CLAUDE_SDK_PROTOCOL,
      /request records who answered and how \(a reply in its thread, or Done\)/,
    );
  });

  it('bucket_send: a new post is read by everyone in the bucket', () => {
    const sdk = bucketSendCapability.descriptions.sdk;
    assert.match(sdk, /names the bucket's people as its readers/i);
    assert.match(CLAUDE_SDK_PROTOCOL, /A new post is read by everyone in the bucket/);
    assert.match(
      mcpDescription('ziggs_bucket_send', bucketSendCapability.annotation ?? 'destructive'),
      /everyone in the bucket/i,
    );
  });

  it('reach_search: a thread hit is read with message_read, not open', () => {
    const mcp = mcpDescription(
      'ziggs_reach_search',
      reachSearchCapability.annotation ?? 'read-only',
    );
    assert.match(mcp, /message_read/);
    assert.doesNotMatch(mcp, /id accepted by ziggs_open|an id to open/i);
    assert.match(
      reachSearchCapability.descriptions.sdk,
      /matching message \(use message_read/,
    );
    const clientSrc = readFileSync(
      join(here, '../../api-client/src/http/ReachSearchClient.ts'),
      'utf8',
    );
    assert.match(clientSrc, /readWith\?: \{ call: 'message_read'; id: string \}/);
  });
});
