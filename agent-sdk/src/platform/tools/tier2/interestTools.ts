import { INTEREST_CAPABILITIES } from '@ziggs-ai/api-client';
import { toolsFromCapabilities } from '../../../tools/capabilityAdapter.js';
import type { ToolDefinition } from '../../../tools/defineTool.js';

// Interests: an open interest in a thing or a topic. Opt-in, like buckets.
export const INTEREST_TOOLS: ToolDefinition[] = toolsFromCapabilities(INTEREST_CAPABILITIES);
