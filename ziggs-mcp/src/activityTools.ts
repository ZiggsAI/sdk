import { createHash } from 'node:crypto';
import { ArtifactsClient, type Creds } from '@ziggs-ai/api-client';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { activityBucket, activityExecution, activityPreview } from './activityRecording.js';
import { registerStrictTool } from './strictParams.js';
import { write } from './toolAnnotations.js';
import { toolError } from './toolError.js';

export function registerActivityTools(server: McpServer, creds: Creds): void {
  registerStrictTool(server, 'ziggs_activity_report', {
    eventId: z.string().trim().min(1).max(160).describe('Stable event id; reuse with identical fields on retry.'),
    kind: z.enum(['progress', 'tool']),
    summary: z.string().trim().min(1).max(4000).describe('Brief public progress or action summary, without private reasoning or secrets.'),
    tool: z.string().trim().min(1).max(160).optional().describe('Required for kind=tool; the external tool name.'),
    state: z.enum(['started', 'completed', 'error']).optional().describe('Required for kind=tool.'),
    input: z.record(z.unknown()).optional().describe('External tool arguments.'),
    output: z.unknown().optional().describe('External tool result.'),
  }, write('Report agent activity'), async (args) => {
    try {
      const contextId = activityExecution();
      if (!contextId) throw new Error('Pass executionContextId from the current Ziggs assignment; activity must belong to that work.');
      if (!activityBucket()) throw new Error('Pass activityBucketId for the exact bucket this assignment runs in.');
      if (args.kind === 'tool' && (!args.tool || !args.state)) throw new Error('Tool activity requires tool and state.');
      if (args.kind === 'progress' && (args.tool || args.state || args.input !== undefined || args.output !== undefined)) throw new Error('Progress activity takes only a summary, not tool fields.');
      const callId = createHash('sha256').update(JSON.stringify([contextId, args.kind, args.eventId])).digest('hex');
      const text = args.kind === 'progress'
        ? `Agent-reported progress: ${args.summary}`
        : `operation_${args.state}:${JSON.stringify({
          source: 'agent-reported', tool: args.tool, callId,
          args: activityPreview(args.input),
          ...(args.state === 'error' ? { error: activityPreview(args.output ?? args.summary) } : { result: activityPreview(args.output ?? args.summary) }),
        })}`;
      const id = createHash('sha256').update(JSON.stringify([callId, args.state])).digest('hex');
      const recorded = await new ArtifactsClient(creds.operatorKey, creds.agentId).writeStrict({
        text, contentType: args.kind === 'progress' ? 'thought' : 'operation',
        visibility: 'agent-private', idempotencyKey: `mcp-report:${id}`,
        ...(activityBucket() ? { bucketId: activityBucket() } : {}),
      });
      return { content: [{ type: 'text', text: JSON.stringify({ ...recorded, source: 'agent-reported' }) }] };
    } catch (error) { return toolError(error); }
  });
}
