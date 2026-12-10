import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { CLAUDE_SDK_PROTOCOL } from '../src/brain/claudeSdkProtocol.js';

describe('hosted protocol: asks, run audience and repeats', () => {
  it('a yes is a card the person presses, filed with access_request, never a link', () => {
    assert.match(CLAUDE_SDK_PROTOCOL, /is a card they press, never a link or steps/);
    assert.match(CLAUDE_SDK_PROTOCOL, /File it with `access_request`/);
    assert.match(CLAUDE_SDK_PROTOCOL, /A yes typed in chat records no approval/);
    // Missing access is no longer something to ask for in a chat message.
    assert.doesNotMatch(CLAUDE_SDK_PROTOCOL, /business detail, decision or missing access/);
  });

  it('a run reads only what everyone it answers can read, and the fix names holders', () => {
    assert.match(CLAUDE_SDK_PROTOCOL, /may read and write only what all of them can read/);
    assert.match(CLAUDE_SDK_PROTOCOL, /asking access for yourself changes nothing/);
    assert.match(CLAUDE_SDK_PROTOCOL, /naming those people in holders/);
  });

  it('a closed task with work left gets a new task, not a request for one', () => {
    assert.match(CLAUDE_SDK_PROTOCOL, /closed while the person still wants the work, open a new one/);
  });

  it('people are addressed, not their assistants', () => {
    assert.match(CLAUDE_SDK_PROTOCOL, /Address people, not their assistants/);
  });

  it('the same blocked status is not sent again', () => {
    assert.match(CLAUDE_SDK_PROTOCOL, /do not send the same status again/);
  });

  it('the tools these lines name are among those it says to look up', () => {
    assert.match(CLAUDE_SDK_PROTOCOL, /`task_create`, `task_update_plan_step`, `grant_list`, `access_request`/);
  });
});
