export * from './TaskClient.js';
export * from './AgreementClient.js';
export * from './MarketplaceClient.js';
export * from './agreementFlows.js';
export {
  ArtifactsClient,
  // Artifact writes name their conversation or work; a lane is never one.
  artifactScope,
  AGREEMENT_LANE_PREFIX,
  ARTIFACT_INLINE_TEXT_MAX_CHARS,
  ARTIFACT_INLINE_TEXT_OVER_LIMIT_HINT,
} from './ArtifactsClient.js';
export type {
  ArtifactVisibility,
  ListArtifactsOptions,
  ListArtifactsQuery,
  ListArtifactsResult,
  WriteArtifactInput,
} from './ArtifactsClient.js';
export {
  ContextReadClient,
  CONTEXT_READ_TYPES,
  CONTEXT_READ_VIA,
  VIA_KINDS,
  parseVia,
  viaHint,
} from './ContextReadClient.js';
export type {
  ContextReadType,
  ContextReadQuery,
  ContextReadEnvelope,
  ContextSnapshotResult,
  ContextSnapshotQuery,
  ContextSnapshotParticipant,
  ViaKind,
} from './ContextReadClient.js';
export { ContextOpenClient, CONTEXT_OPEN_KINDS } from './ContextOpenClient.js';
export { CallerContextClient } from './CallerContextClient.js';
export type { CallerContextView } from './CallerContextClient.js';
export type {
  ContextOpenKind,
  ContextOpenOutcome,
  ContextOpenRef,
  ContextOpenBody,
  ResourceAction,
  ResourceActionCall,
  ContextOpenAccess,
  ContextOpenResult,
  ContextExplainResult,
} from './ContextOpenClient.js';
export { ContextDiscoveryClient } from './ContextDiscoveryClient.js';
export type { DiscoverableItem } from './ContextDiscoveryClient.js';
export { ReachSearchClient } from './ReachSearchClient.js';
export type {
  ReachSearchHit,
  ReachSearchHow,
  ReachSearchResult,
} from './ReachSearchClient.js';
export { IntroductionsClient } from './IntroductionsClient.js';
export { PartiesClient, type PartyNotesView } from './PartiesClient.js';
export type {
  IntroductionView,
  IntroductionFrom,
  IntroductionStatus,
  IntroductionOutcome,
  MintIntroductionInput,
} from './IntroductionsClient.js';
export { GrantsClient } from './GrantsClient.js';
export type { ListGrantsQuery, ListGrantsResult, UnreadableRail } from './GrantsClient.js';
export { ContextGrantsClient } from './ContextGrantsClient.js';
export type {
  ContextGrantRecord,
  ContextGrantScope,
  ContextGrantScopeKind,
  ContextTemporal,
  IssueContextGrantInput,
  DelegateContextGrantInput,
  DelegateContextGrantResult,
  ReachEntry,
  GrantReachResult,
} from './ContextGrantsClient.js';
export {
  grantCaveat,
  CONTEXT_GRANT_SCOPE_KINDS,
  GRANT_SCOPE_KINDS,
} from './grants.js';
export type {
  GrantView,
  GrantScopeKind,
  GrantScopeView,
  GrantCaveatView,
  GrantHealth,
  GrantHolderKind,
  GrantAccessKind,
  GrantBasisKind,
} from './grants.js';
export { PaymentsClient } from './PaymentsClient.js';
export type {
  PaymentsError,
  WalletBalance,
  WalletRef,
  PaymentGrantView,
  PaymentGrantEnvelope,
  RevokeGrantResult,
} from './PaymentsClient.js';
export {
  ConnectionsClient,
  assertNoLeakedConnectionSecret,
} from './ConnectionsClient.js';
export type {
  ConnectionsError,
  ConnectionProxyParams,
  ConnectionGrant,
  ConnectionWithGrants,
  AppActionDetail,
  AppActionDetails,
  AppToolAnnotations,
  ConnectionApp,
  ConnectionProviderDescriptor,
  McpConnectionRequestParams,
} from './ConnectionsClient.js';
export {
  fetchMyOrgs,
  resolveOrgSelector,
  fetchDelegateAccess,
  fetchHostedAgentAccess,
  fetchSessionAccess,
} from './OrgsClient.js';
export type { MyOrg, OrgResolution } from './OrgsClient.js';
export { AgentSearchClient } from './AgentSearchClient.js';
export { TelemetryClient } from './TelemetryClient.js';
export { InboxClient } from './InboxClient.js';
export { BucketsClient, BUCKET_ITEM_KINDS } from './BucketsClient.js';
export {
  InterestsClient,
  INTEREST_THING_KINDS,
  type InterestAbout,
  type InterestThingKind,
  type InterestView,
  type MakeInterestInput,
} from './InterestsClient.js';
export type {
  BucketItemKind,
  BucketItemRef,
  BucketItemPage,
  BucketAddMembersResult,
  BucketContents,
  BucketThread,
  BucketJoinResult,
  BucketMessage,
  BucketInsertResult,
  BucketMisfit,
  BucketMisfitChoice,
  BucketShare,
  BucketView,
} from './BucketsClient.js';
export { SessionsClient } from './SessionsClient.js';
export type { AssistantSessionRow } from './SessionsClient.js';
export {
  planInboxAck,
  planPartialInboxAck,
  inboxAckAllowed,
  inboxAckHandledIds,
} from '../inboxAck.js';
export type {
  InboxAckDecision,
  InboxAckStep,
  InboxAckEnvelope,
  PlanInboxAckOptions,
} from '../inboxAck.js';
// The lane header, built in one place — see operatorHeaders.ts. Exported
// because the MCP transports in agent-sdk and ziggs-mcp send it too, and a
// copy of a header nobody notices missing goes stale unseen.
export {
  laneUnderAgreement,
  buildOperatorHeaders,
  buildCredsHeaders,
} from './operatorHeaders.js';

export { backendToolPick, type ToolPickOption, type ToolPickAnswer, type PickTool } from './ToolPickClient.js';



export * from './MessageRecordsClient.js';
