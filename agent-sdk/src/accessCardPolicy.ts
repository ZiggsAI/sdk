/** Filing a person's yes is a card. The rule names the tool only when the agent holds it. */
const REQUEST = 'access_request';

/**
 * The "person's yes is a card" lines for an agent holding `toolNames`.
 * Naming `access_request` when the agent does not have it reads as a card
 * that was filed, and there is nothing to press.
 */
export function accessCardPolicyFor(toolNames: Iterable<string>): string {
  if (new Set(toolNames).has(REQUEST)) {
    return [
      "- Anything that needs a person's yes (access, a share, contact, an app, spending) is a card they press, never a link or steps for them to do by hand. File it with `access_request` or the approval action the refusal names, then tell them once that it waits on their card. A yes typed in chat records no approval; only the card does.",
      '- A run answers everyone in the conversation or work that woke you, and it may read and write only what all of them can read. When a refusal says some of them cannot read something you hold, asking access for yourself changes nothing: file `access_request` for that item naming those people in holders, so its owner gets one card, or use it in a run that answers only people who can read it.',
      '- If contact or sharing is refused, ask the person you work for with `access_request` (scopeKind contact for contact) for the contact and the exact information needed. You inherit neither their contacts nor their private records. An introduction, hire, message grant and work assignment have separate effects; never create a bucket or a hire merely to bypass a refusal.',
    ].join('\n');
  }
  return [
    "- Anything that needs a person's yes (access, a share, contact, an app, spending) is blocked: you have no way to file a card they press. Say what is blocked and stop. Never say a card or an approval exists, and never treat a missing tool as a refusal you already made.",
    '- A run answers everyone in the conversation or work that woke you, and it may read and write only what all of them can read. When a refusal says some of them cannot read something you hold, asking access for yourself changes nothing: you cannot name those people on a request, so use it in a run that answers only people who can read it, or say what is blocked.',
    '- If contact or sharing is refused, say what is blocked and stop. You cannot ask the person you work for for that contact here. You inherit neither their contacts nor their private records. An introduction, hire, message grant and work assignment have separate effects; never create a bucket or a hire merely to bypass a refusal.',
  ].join('\n');
}

/** The lines for an agent that holds `access_request` (Ziggs imports this text). */
export const ACCESS_CARD_POLICY = accessCardPolicyFor([REQUEST]);
