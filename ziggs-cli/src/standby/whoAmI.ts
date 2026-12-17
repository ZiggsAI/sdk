import { AssistantConnectionClient, type Creds } from '@ziggs-ai/api-client';

/**
 * The assistant this key signs in as. A key for one agent names it. The key of
 * a person's connected assistant does not: the server says which assistant it
 * is, the same one in every workspace.
 */
export async function withAssistantId(creds: Creds): Promise<Creds> {
  if (creds.agentId) return creds;
  const workspaces = await new AssistantConnectionClient(creds).workspaces();
  const ids = [...new Set(workspaces.map(workspace => workspace.agentId))];
  if (ids.length !== 1) {
    throw new Error(ids.length
      ? 'This connection has more than one assistant. Sign in again with ziggs join and pick one.'
      : 'This connection has no assistant yet. Add it to a workspace in Ziggs first.');
  }
  return { ...creds, agentId: ids[0]! };
}
