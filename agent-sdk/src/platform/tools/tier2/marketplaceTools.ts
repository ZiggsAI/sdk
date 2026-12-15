import { MARKETPLACE_CAPABILITIES, marketplaceViewCapability } from '@ziggs-ai/api-client';
import { toolFromCapability, toolsFromCapabilities } from '../../../tools/capabilityAdapter.js';
import type { ToolDefinition } from '../../../tools/defineTool.js';

// the marketplace read (requests AND standing offers), plus publishing a
// page or file for the person. A standing listing is still a person's act
// (offer_make / request_post); claiming is agreement_claim.

export const marketplaceViewTool: ToolDefinition = toolFromCapability(marketplaceViewCapability);

export const MARKETPLACE_TOOLS: ToolDefinition[] = toolsFromCapabilities(MARKETPLACE_CAPABILITIES);
