import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTEXT_GRANT_SCOPE_KINDS,
  GRANT_SCOPE_KINDS,
} from '../src/http/grants.js';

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
});
