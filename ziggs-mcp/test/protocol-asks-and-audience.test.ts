import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { renderConnectText } from '../src/protocol/connectText.js';
import { renderInstructions } from '../src/protocol/delegateProtocol.js';

describe('connected clients: asks, work audience, workspaces, people', () => {
  for (const door of ['directory', 'compact'] as const) {
    it(`the ${door} connect text makes a yes a card and names holders`, () => {
      const text = renderConnectText(door);
      assert.match(text, /holders names others who must read it/);
      assert.match(text, /A yes is that card, never a link or steps/);
    });
  }

  it('the full protocol carries the work audience, workspace and people rules', () => {
    const text = renderInstructions();
    assert.match(text, /never send them a link or steps to do it by hand/);
    assert.match(text, /may read and write only what all of them can read/);
    assert.match(text, /naming those readers in holders/);
    assert.match(text, /passing that workspace as orgId/);
    assert.match(text, /Address people, not their assistants/);
  });
});
