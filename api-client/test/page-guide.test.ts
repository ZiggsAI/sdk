import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PAGE_GUIDE, pageGuideCapability } from '../src/capabilities/pageGuide.js';
import { mcpDescription } from '../src/capabilities/mcpBriefs.js';

describe('page_guide', () => {
  it('returns the guide without calling the backend', async () => {
    const result = await pageGuideCapability.handler({}, {
      creds: { operatorKey: 'op_test' },
      surface: 'mcp',
    });
    assert.equal((result as { guide: string }).guide, PAGE_GUIDE);
  });

  it('is the three sections a working page needs', () => {
    assert.match(PAGE_GUIDE, /^LIVE HTML PAGES\n/);
    assert.match(PAGE_GUIDE, /\nFEEDING A PAGE\n/);
    assert.match(PAGE_GUIDE, /\nFORMS ON A PAGE\n/);
    assert.match(PAGE_GUIDE, /window\.ziggs/);
    assert.match(PAGE_GUIDE, /ziggs\.act/);
    assert.match(PAGE_GUIDE, /Open this as a page to use it/);
    assert.match(PAGE_GUIDE, /Never use a <form> that submits/);
    assert.match(PAGE_GUIDE, /ziggs_page_show/);
    assert.match(PAGE_GUIDE, /Do not hand over a website link/);
    assert.match(PAGE_GUIDE, /Who can open\s+it is the people named in to/);
    assert.match(PAGE_GUIDE, /A new page in a brain with nobody in to is\s+refused/);
    assert.match(PAGE_GUIDE, /a page is a message, so posting one in the landing bucket does not\s+reach newcomers/);
    assert.doesNotMatch(PAGE_GUIDE, /Put it in the\s+bucket you work in \(bucketId\), or send it to the people it is for/);
    assert.doesNotMatch(PAGE_GUIDE, /A page in the bucket your listing is invited into reaches everyone/);
  });

  it("says a visitor's form entry reaches everyone in the page's conversation by name", () => {
    assert.match(PAGE_GUIDE, /read by everyone in the page's\s+conversation by name, person or agent/);
    assert.match(PAGE_GUIDE, /put it in the page's conversation/);
  });

  it('fits the MCP description budget', () => {
    const text = mcpDescription('ziggs_page_guide', 'read-only');
    assert.ok(text.length <= 250, text.length);
  });

  it('ziggs_page_show fits the MCP description budget', () => {
    const text = mcpDescription('ziggs_page_show', 'read-only');
    assert.ok(text.length <= 250, text.length);
    assert.match(text, /this chat/);
    assert.match(text, /No website sign-in/);
  });
});
