import {
  appCallCapability,
  appListCapability,
  requestConnectionCapability,
} from '@ziggs-ai/api-client';
import type { ToolDefinition } from '../../../tools/defineTool.js';
import { toolFromCapability } from '../../../tools/capabilityAdapter.js';

// Two tools for every app shared with an agent, MCP server or built-in
// connector alike: app_list says what it has (and, for one app, what that app
// can do); app_call runs one tool. The grant decides each call; no task is
// needed. connection_request asks a person for an app the agent lacks.

export const appListTool: ToolDefinition = toolFromCapability(appListCapability);
export const appCallTool: ToolDefinition = toolFromCapability(appCallCapability);
export const requestConnectionTool: ToolDefinition = toolFromCapability(
  requestConnectionCapability,
);

export const APP_TOOLS: ToolDefinition[] = [appListTool, appCallTool, requestConnectionTool];
