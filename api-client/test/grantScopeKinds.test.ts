import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTEXT_GRANT_SCOPE_KINDS,
  GRANT_SCOPE_KINDS,
} from '../src/http/grants.js';
import { listGrantsCapability } from '../src/capabilities/grants.js';
import { mcpDescription } from '../src/capabilities/mcpBriefs.js';

describe('grant scope kinds (ZIG-1557)', () => {
  it('names every rail the server GET /grants?scopeKind= accepts', () => {
    assert.deepEqual([...GRANT_SCOPE_KINDS], [
      'message',
      'address',
      'agreement',
      'org',
      'artifact',
      'task',
      'person',
      'contact',
      'work',
      'thread',
      'agent',
      'workspace',
      'connection',
      'wallet',
      'platform',
      'approval',
      'interest',
      'consent',
      'inbox',
    ]);
    assert.deepEqual([...CONTEXT_GRANT_SCOPE_KINDS], [
      'message',
      'address',
      'agreement',
      'org',
      'artifact',
      'task',
      'person',
      'contact',
      'work',
      'thread',
      'agent',
      'workspace',
      'connection',
      'wallet',
      'platform',
      'approval',
      'interest',
    ]);
  });

  it('names work as giving tasks and contact as messaging', () => {
    assert.match(listGrantsCapability.descriptions.sdk, /work.*give that person or agent tasks/i);
    assert.match(listGrantsCapability.descriptions.sdk, /contact.*message them/i);
    const mcp = mcpDescription(listGrantsCapability.names.mcp, listGrantsCapability.annotation);
    assert.match(mcp, /work is giving them tasks/i);
    assert.match(mcp, /contact is messaging them/i);
    assert.ok(mcp.length <= 250, mcp.length);
  });
});
