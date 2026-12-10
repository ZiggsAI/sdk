import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { CLAUDE_SDK_PROTOCOL } from '../src/brain/claudeSdkProtocol.js';

describe('hosted protocol: message formatting', () => {
  it('tells the agent that chat renders Markdown and lists go as bullets', () => {
    assert.match(CLAUDE_SDK_PROTOCOL, /Ziggs chat shows message text as Markdown/);
    assert.match(CLAUDE_SDK_PROTOCOL, /Write a list as bullet lines/);
  });
});
