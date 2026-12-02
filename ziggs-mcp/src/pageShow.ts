import {
  CallerContextClient,
  ContextOpenClient,
  MessageRecordsClient,
  type CallerContextView,
  type Creds,
} from '@ziggs-ai/api-client';
import type { MessageRecord } from '@ziggs-ai/contracts';
import { pageCardResult, type PageCardData, type PageCardViewer } from './pageCard.js';
import { toolError } from './toolError.js';

const HTML_DOCUMENT = /^\s*(?:<!doctype\s+html|<html)(?:\s|>)/i;

function messageIdOf(ref: string): string | null {
  const trimmed = ref.trim();
  if (!trimmed) return null;
  const pages = trimmed.match(/\/pages\/([^/?#]+)/i);
  if (pages?.[1]) return decodeURIComponent(pages[1]);
  if (/^https?:\/\//i.test(trimmed)) return null;
  return trimmed;
}

function htmlOf(opened: { page?: { items?: unknown[] } }): string | null {
  const first = opened.page?.items?.[0];
  if (!first || typeof first !== 'object' || Array.isArray(first)) return null;
  const text = (first as { text?: unknown }).text;
  if (typeof text !== 'string' || !HTML_DOCUMENT.test(text)) return null;
  return text;
}

function viewerOf(callers: CallerContextView): PageCardViewer {
  const user = callers.session?.user;
  const username =
    user && typeof user === 'object' && typeof (user as { username?: unknown }).username === 'string'
      ? (user as { username: string }).username
      : null;
  const userId =
    user && typeof user === 'object' && typeof (user as { id?: unknown }).id === 'string'
      ? (user as { id: string }).id
      : callers.principalId;
  const activeOrgId = callers.activeOrgId ?? callers.workspaces?.activeOrgId ?? null;
  return {
    principalId: callers.principalId,
    activeOrgId,
    userId,
    username,
    orgId: activeOrgId,
  };
}

function asCard(message: MessageRecord, html: string, viewer: PageCardViewer): PageCardData {
  const page = message.page;
  if (!page?.id) {
    throw Object.assign(new Error('That message does not carry a page.'), { code: 'NOT_A_PAGE' });
  }
  return {
    title: message.content.text.trim() || 'Page',
    html,
    rootMessageId: message.rootMessageId,
    versionMessageId: message.messageId,
    artifactId: page.id,
    authorId: message.sender.ref,
    authorName: message.sender.name,
    viewer,
  };
}

/**
 * Load the page a message carries, as HTML, plus who is looking, so the view
 * can draw it in the chat and answer window.ziggs through this assistant.
 */
export async function loadPageCard(ref: string, creds: Creds) {
  const messageId = messageIdOf(ref);
  if (!messageId) {
    throw Object.assign(
      new Error('Name the message or /pages/ address that carries the page.'),
      { code: 'INVALID_INPUT' },
    );
  }
  const agentId = creds.agentId ?? '';
  const messages = new MessageRecordsClient(creds.operatorKey, agentId);
  const open = new ContextOpenClient(creds.operatorKey, agentId);
  const callers = new CallerContextClient(creds.operatorKey, agentId);
  const message = await messages.get(messageId);
  if (!message.page?.id) {
    throw Object.assign(new Error('That message does not carry a page.'), { code: 'NOT_A_PAGE' });
  }
  const [opened, who] = await Promise.all([
    open.open({ artifactId: message.page.id, html: true }),
    callers.getCallers(),
  ]);
  const html = htmlOf(opened);
  if (!html) {
    throw Object.assign(new Error('That page has no HTML to show.'), { code: 'NOT_A_PAGE' });
  }
  return pageCardResult(asCard(message, html, viewerOf(who)));
}

export async function pageShowToolResult(ref: unknown, creds: Creds) {
  try {
    if (typeof ref !== 'string' || !ref.trim()) {
      throw Object.assign(
        new Error('Name the message or /pages/ address that carries the page.'),
        { code: 'INVALID_INPUT' },
      );
    }
    return await loadPageCard(ref, creds);
  } catch (error) {
    return toolError(error);
  }
}
