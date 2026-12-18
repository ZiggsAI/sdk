import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CLAUDE_SDK_PROTOCOL } from '../src/brain/claudeSdkProtocol.js';
import { STORE_SEARCH_BEFORE_DECLINE_POLICY, storeSearchBeforeDeclinePolicyFor } from '../src/storeSearchBeforeDeclinePolicy.js';

describe('ZIG-2607 store search before decline', () => {
  it('policy names search tools and request_post with person consent', () => {
    assert.match(STORE_SEARCH_BEFORE_DECLINE_POLICY, /agent_search/);
    assert.match(STORE_SEARCH_BEFORE_DECLINE_POLICY, /marketplace_view/);
    assert.match(STORE_SEARCH_BEFORE_DECLINE_POLICY, /app_list/);
    assert.match(STORE_SEARCH_BEFORE_DECLINE_POLICY, /food orders/i);
    assert.match(STORE_SEARCH_BEFORE_DECLINE_POLICY, /request_post/);
    assert.match(STORE_SEARCH_BEFORE_DECLINE_POLICY, /agreement_propose/);
    assert.match(STORE_SEARCH_BEFORE_DECLINE_POLICY, /after the person agrees/i);
  });

  it('does not name app_list when the agent does not hold it', () => {
    const rule = storeSearchBeforeDeclinePolicyFor(['agent_search', 'marketplace_view']);
    assert.equal(rule.includes('`app_list`'), false);
  });

  it('hosted protocol includes the policy once', () => {
    assert.ok(CLAUDE_SDK_PROTOCOL.includes(STORE_SEARCH_BEFORE_DECLINE_POLICY));
    const hits = CLAUDE_SDK_PROTOCOL.split(STORE_SEARCH_BEFORE_DECLINE_POLICY).length - 1;
    assert.equal(hits, 1);
  });
});