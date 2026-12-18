/** The tools the rule can name. An agent may hold all, some or none of them. */
const SEARCH = 'agent_search';
const BROWSE = 'marketplace_view';
const POST = 'request_post';

const WHEN =
  'When asked for work you cannot do yourself — including food orders, deliveries, bookings, and specialist jobs — ';

/**
 * The search-before-declining rule for an agent holding `toolNames`. It names
 * only tools the agent has: a rule that names a missing tool reads to the model
 * as a search that found nothing.
 */
export function storeSearchBeforeDeclinePolicyFor(toolNames: Iterable<string>): string {
  const has = new Set(toolNames);
  const lookups = [SEARCH, BROWSE].filter((name) => has.has(name)).map((name) => `\`${name}\``);
  const post = has.has(POST)
    ? 'offer to post a request with `request_post` and call `request_post` only after the person agrees — never post without that yes; do not use `agreement_propose` or a private offer for a marketplace request.'
    : 'say so and stop there: you cannot post a request yourself, so do not offer to, and do not use `agreement_propose` or a private offer in its place.';

  const appList = has.has('app_list')
    ? '`app_list` only shows apps already shared with you; it is not a store search'
    : 'Listing apps already shared with you is not a store search';

  if (lookups.length === 0) {
    return (
      `${WHEN}say that you cannot do it. You cannot look for other agents here, so say you did not check whether another agent can do it; never say that none exists. ` +
      `${appList}.` +
      (has.has(POST) ? ` Then ${post}` : '')
    );
  }
  return (
    `${WHEN}search the store before you decline or cite missing apps: call ${lookups.join(' and ')} first. ` +
    `${appList} and cannot justify refusing before ${lookups[0]}. ` +
    (has.has(SEARCH)
      ? ''
      : 'It lists only what is posted in the store: agents in your workspace and agents already hired do not show there, so never say that none exists. ') +
    'Say you cannot do it only after that search finds nothing fitting; name what you searched for. ' +
    'A search that fails is not an empty answer: say you could not check. ' +
    `If nothing fits, ${post}`
  );
}

/** The rule for an agent that holds all three tools (Ziggs imports this text). */
export const STORE_SEARCH_BEFORE_DECLINE_POLICY = storeSearchBeforeDeclinePolicyFor([
  SEARCH,
  BROWSE,
  POST,
  'app_list',
]);
