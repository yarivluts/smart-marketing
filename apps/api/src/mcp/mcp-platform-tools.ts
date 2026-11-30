/* eslint-disable @typescript-eslint/no-explicit-any -- matches mcp-tools.ts toolInputSchema callback pattern. */
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  AdPlatformDetailsInvalidError,
  ApiKeyNotFoundError,
  applyFieldMappingToDelivery,
  archiveOrgPerson,
  archiveResourceTemplate,
  AttachmentNotApprovedError,
  AttachmentNotCredentialError,
  AttachmentNotFoundError,
  AttachmentNotPendingError,
  checkAdPlatformConnection,
  claimTvPairing,
  completeOnboarding,
  createFieldMapping,
  createMetaLookalikeAudience,
  createOrgPerson,
  createResourceTemplate,
  CredentialSecretNotSetError,
  decideResourceAttachment,
  detachResource,
  disableFieldMapping,
  disableHookEndpoint,
  disablePlugin,
  dismissQuarantinedRecord,
  DuplicatePluginManifestError,
  EmailNotVerifiedError,
  EmptyIngestBatchError,
  enableFieldMapping,
  enableHookEndpoint,
  enablePlugin,
  ensureTouchpointSchemaRegistered,
  EnvironmentNotFoundError,
  FieldMappingDisabledError,
  FieldMappingNotFoundError,
  getConfirmedFunnelSteps,
  getHookDeliveryForProject,
  getOnboardingState,
  getProjectCostQuota,
  getWarehouseFreshnessForProject,
  HookDeliveryAlreadyAppliedError,
  HookDeliveryDiscardedError,
  HookDeliveryNotFoundError,
  HookEndpointNotFoundError,
  ingestBatch,
  IngestBatchTooLargeError,
  installBuiltinMetricPack,
  installPlugin,
  InvalidAllowedOriginsError,
  InvalidApiKeyNameError,
  InvalidCostQuotaError,
  InvalidFieldMappingError,
  InvalidMetaLookalikeAudienceRequestError,
  InvalidOnboardingSelectionError,
  InvalidPluginConfigError,
  InvalidPluginInstallStateError,
  InvalidSamplePayloadError,
  InvalidScopeSelectionError,
  InvalidSessionReplayUrlTemplateError,
  InvalidTvPairingError,
  InvalidWriteTierError,
  InviteAlreadyResolvedError,
  InviteEmailMismatchError,
  inviteMemberToOrganization,
  LastOwnerError,
  listActiveAttachmentsForProject,
  listApiKeysForProject,
  listAttachmentsForProject,
  listAuditLogEntriesForOrg,
  listBuiltinMetricPacks,
  listEnvironmentsForProject,
  listFailedPipelineMessagesForProject,
  listFieldMappingsForProject,
  listHookDeliveriesForProject,
  listMcpOAuthGrantsForProject,
  listMetaLookalikeAudiencesForInstall,
  listOnboardingMetricPacks,
  listOrchestrationRunsForProject,
  listOrgMembersWithProfiles,
  listOrgPeople,
  listOrgProjects,
  listPendingAttachmentsForOrg,
  listPluginInstallsForProject,
  listPluginManifestsForOrg,
  listQuarantinedRecordsForProject,
  listQueryCostLogEntriesForProject,
  listQueuedPipelineMessagesForProject,
  listResourceTemplates,
  listSharedCredentials,
  listSourcePluginRunsForInstall,
  listTvPairingsForProject,
  markOnboardingSourceConnected,
  McpOAuthGrantNotFoundError,
  MembershipAlreadyExistsError,
  MembershipNotActiveError,
  MembershipNotFoundError,
  MembershipNotSuspendedError,
  MetaLookalikeAudienceCreationFailedError,
  MetaLookalikeSeedAudienceNotReadyError,
  MissingSignatureHeaderNameError,
  NotAnAdPlatformCredentialError,
  NotASourcePluginError,
  NotAPublishableKeyError,
  NotMetaCustomAudiencePluginError,
  PluginAlreadyInstalledError,
  PluginInstallNotActiveError,
  PluginInstallNotFoundError,
  PluginManifestNotFoundError,
  PluginScopeConsentMismatchError,
  ProjectNotFoundError,
  ProjectRequiredForRoleError,
  ProjectScopedRoleNotAllowedError,
  pushResourceAttachment,
  QuarantinedRecordNotActionableError,
  QuarantinedRecordNotFoundError,
  reactivateOrgMember,
  registerPluginManifest,
  removeOrgMember,
  renameApiKey,
  replayFailedPipelineMessagesForProject,
  replayQuarantinedRecord,
  requestResourceAttachment,
  resolveAdStudioExportDestinations,
  ResourceNotFoundError,
  revokeApiKey,
  revokeMcpOAuthGrant,
  revokeTvPairing,
  RoleNotChangeableError,
  runSourcePluginInstall,
  selectOnboardingMetricPack,
  setApiKeyAllowedOrigins,
  setHookDeliveryStatus,
  setProjectCostQuota,
  setProjectSessionReplayUrlTemplate,
  setResourceAttachmentWriteTier,
  SharedCredentialNotFoundError,
  suggestFieldMappingRules,
  suspendOrgMember,
  sweepQueuedPipelineMessagesForProject,
  syncAllSchemaMartViewsForProject,
  TargetSchemaNotRegisteredError,
  testRunFieldMapping,
  triggerOrchestrationRun,
  TvPairingNotFoundError,
  TvPairingRevokedError,
  unarchiveOrgPerson,
  unarchiveResourceTemplate,
  uninstallPlugin,
  UnknownBuiltinMetricPackError,
  updateFieldMapping,
  updateHookEndpoint,
  updateMemberRole,
  updateOrgPerson,
  updatePluginInstallConfig,
  updateResourceTemplate,
  updateTvPairingSettings,
  verifyAuditLogChainForOrg,
  type ConnectionWriteTier,
  type IngestBatchInput,
  type OnboardingPackKey,
  type OnboardingSourceConnectionMethod,
  type ResourceKind,
  type ResourceTemplateType,
  type SharedCredentialModel,
  type TvPairingModel,
} from '@growthos/firebase-orm-models';
import {
  isInvitableRole,
  isInviteRole,
  PluginManifestValidationError,
  type MappingRuleInput,
  type Permission,
} from '@growthos/shared';
import type { McpAuthContext } from './mcp-auth.guard';
import {
  actorId,
  EXTERNAL_READ_ANNOTATIONS,
  EXTERNAL_WRITE_ANNOTATIONS,
  IDEMPOTENT_WRITE_ANNOTATIONS,
  READ_ONLY_ANNOTATIONS,
  resolveKmsBestEffort,
  resolveTargetEnvironment,
  runPermissionGatedTool,
  WRITE_ANNOTATIONS,
} from './mcp-helpers';
import { auditedToolHandler, errorResult, textResult, toolInputSchema, type ToolResult } from './mcp-tools';

/**
 * Platform, Data Pipeline, Plugins, Connections, Organization Resources, Keys, Members, Quotas,
 * Audit Log, Onboarding, Project Settings, and TV Wallboard tools over MCP.
 *
 * Security invariants preserved identically to `apps/web`:
 * - Exact permission parity (e.g. `keys.manage`, `members.manage`, `resources.manage`, `plugin.install`, `audit.read`)
 * - Never returns `encrypted_secret`, hook signing secrets, key hashes/raw keys, or TV pairing tokens
 * - Never exposes API key minting over MCP
 * - Enforces single-environment isolation for environment-bound API keys on every env-scoped tool
 */

function describePlatformToolError(error: unknown): string {
  if (
    error instanceof ProjectNotFoundError ||
    error instanceof HookEndpointNotFoundError ||
    error instanceof HookDeliveryNotFoundError ||
    error instanceof FieldMappingNotFoundError ||
    error instanceof QuarantinedRecordNotFoundError ||
    error instanceof PluginManifestNotFoundError ||
    error instanceof PluginInstallNotFoundError ||
    error instanceof ResourceNotFoundError ||
    error instanceof AttachmentNotFoundError ||
    error instanceof SharedCredentialNotFoundError ||
    error instanceof ApiKeyNotFoundError ||
    error instanceof McpOAuthGrantNotFoundError ||
    error instanceof MembershipNotFoundError ||
    error instanceof TvPairingNotFoundError
  ) {
    return 'Not found.';
  }
  if (error instanceof InvalidFieldMappingError) {
    return `Invalid field mapping: ${error.reasons.join('; ')}`;
  }
  if (error instanceof InvalidTvPairingError) {
    return error.reasons.join('; ');
  }
  if (
    error instanceof EmptyIngestBatchError ||
    error instanceof IngestBatchTooLargeError ||
    error instanceof EnvironmentNotFoundError ||
    error instanceof MissingSignatureHeaderNameError ||
    error instanceof TargetSchemaNotRegisteredError ||
    error instanceof InvalidSamplePayloadError ||
    error instanceof FieldMappingDisabledError ||
    error instanceof HookDeliveryDiscardedError ||
    error instanceof HookDeliveryAlreadyAppliedError ||
    error instanceof QuarantinedRecordNotActionableError ||
    error instanceof DuplicatePluginManifestError ||
    error instanceof PluginAlreadyInstalledError ||
    error instanceof InvalidPluginInstallStateError ||
    error instanceof PluginScopeConsentMismatchError ||
    error instanceof InvalidPluginConfigError ||
    error instanceof PluginManifestValidationError ||
    error instanceof UnknownBuiltinMetricPackError ||
    error instanceof PluginInstallNotActiveError ||
    error instanceof NotASourcePluginError ||
    error instanceof NotMetaCustomAudiencePluginError ||
    error instanceof MetaLookalikeSeedAudienceNotReadyError ||
    error instanceof InvalidMetaLookalikeAudienceRequestError ||
    error instanceof MetaLookalikeAudienceCreationFailedError ||
    error instanceof AdPlatformDetailsInvalidError ||
    error instanceof NotAnAdPlatformCredentialError ||
    error instanceof CredentialSecretNotSetError ||
    error instanceof InvalidOnboardingSelectionError ||
    error instanceof InvalidSessionReplayUrlTemplateError ||
    error instanceof AttachmentNotPendingError ||
    error instanceof AttachmentNotApprovedError ||
    error instanceof InvalidScopeSelectionError ||
    error instanceof AttachmentNotCredentialError ||
    error instanceof InvalidWriteTierError ||
    error instanceof InvalidAllowedOriginsError ||
    error instanceof NotAPublishableKeyError ||
    error instanceof InvalidApiKeyNameError ||
    error instanceof MembershipAlreadyExistsError ||
    error instanceof ProjectRequiredForRoleError ||
    error instanceof ProjectScopedRoleNotAllowedError ||
    error instanceof InviteAlreadyResolvedError ||
    error instanceof InviteEmailMismatchError ||
    error instanceof EmailNotVerifiedError ||
    error instanceof LastOwnerError ||
    error instanceof RoleNotChangeableError ||
    error instanceof MembershipNotActiveError ||
    error instanceof MembershipNotSuspendedError ||
    error instanceof InvalidCostQuotaError ||
    error instanceof TvPairingRevokedError
  ) {
    return error.message;
  }
  throw error;
}

function sanitizeCredential(credential: SharedCredentialModel) {
  return {
    id: credential.id,
    name: credential.name,
    provider: credential.provider,
    available_scopes: credential.available_scopes ?? [],
    connected_via: credential.connected_via ?? null,
    token_expires_on: credential.token_expires_on ?? null,
    last_checked_on: credential.last_checked_on ?? null,
    last_check_status: credential.last_check_status ?? null,
    last_check_account: credential.last_check_account ?? null,
    archived_at: credential.archived_at ?? null,
    has_secret: Boolean(credential.encrypted_secret),
  };
}

function sanitizeTvPairing(pairing: TvPairingModel) {
  return {
    id: pairing.id,
    label: pairing.label,
    board_ids: pairing.board_ids,
    rotation_seconds: pairing.rotation_seconds,
    reduced_motion: pairing.reduced_motion,
    claimed_at: pairing.claimed_at ?? null,
    claimed_by: pairing.claimed_by ?? null,
    session_expires_at: pairing.session_expires_at ?? null,
    revoked_at: pairing.revoked_at ?? null,
    revoked_by: pairing.revoked_by ?? null,
  };
}

function serializeHookEndpointSafe(endpoint: any) {
  return {
    id: endpoint.id,
    name: endpoint.name,
    kind: endpoint.kind,
    auth_mode: endpoint.auth_mode ?? endpoint.authMode ?? null,
    signature_header_name: endpoint.signature_header_name ?? endpoint.signatureHeaderName ?? null,
    disabled_at: endpoint.disabled_at ?? endpoint.disabledAt ?? null,
    environment_id: endpoint.environment_id ?? endpoint.environmentId ?? null,
  };
}

const mappingRuleShape = z.object({
  targetField: z.string().min(1),
  transform: z.string().min(1),
  sourcePath: z.string().optional(),
  castType: z.string().optional(),
  template: z.string().optional(),
  staticValue: z.string().optional(),
});

export function registerMcpPlatformTools(server: McpServer, auth: McpAuthContext): void {
  const run = <Args>(permission: Permission, args: unknown, handler: (args: Args) => Promise<ToolResult>) =>
    runPermissionGatedTool(auth, permission, args, handler, describePlatformToolError);

  // ── Ingest, Hook Deliveries, Field Mappings, Quarantine, Pipeline, Orchestration ─────────────

  server.registerTool(
    'ingest_records',
    {
      title: 'Ingest event, entity, or measure records',
      description:
        'Ingests up to 1,000 schema-validated event, entity, or measure records into this project (scoped to an API key\'s bound environment, or target environment for OAuth). Requires "ingest.write".',
      inputSchema: toolInputSchema({
        kind: z.enum(['event', 'entity', 'measure']).describe('Record stream kind: event, entity, or measure.'),
        entity_type: z.string().optional().describe('Required when kind is "entity": entity schema name (e.g. "customer", "subscription").'),
        records: z.array(z.record(z.unknown())).min(1).max(1000).describe('Array of JSON record payloads matching the active schema and GrowthOS envelope.'),
        environment: z.string().optional().describe('Optional environment name ("dev", "staging", "prod") or id. API keys are restricted to their bound environment.'),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'ingest_records', async (args: any) =>
      run('ingest.write', args, async (a: { kind: 'event' | 'entity' | 'measure'; entity_type?: string; records: Record<string, unknown>[]; environment?: string }) => {
        const resolvedEnv = await resolveTargetEnvironment(auth, a.environment);
        if ('error' in resolvedEnv) return resolvedEnv.error;
        let input: IngestBatchInput;
        if (a.kind === 'entity') {
          if (!a.entity_type?.trim()) return errorResult('entity_type is required when kind is "entity".');
          input = { kind: 'entity', type: a.entity_type.trim(), records: a.records };
        } else if (a.kind === 'event') {
          input = { kind: 'event', records: a.records };
        } else {
          input = { kind: 'measure', records: a.records };
        }
        const summary = await ingestBatch({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          environmentId: resolvedEnv.environmentId,
          input,
        });
        return textResult({ environment: resolvedEnv, summary });
      }),
    ),
  );

  server.registerTool(
    'manage_hook_endpoint',
    {
      title: 'Update, enable, or disable a webhook endpoint',
      description:
        'Updates display name or signature header, enables, or disables an inbound webhook endpoint in this project. Never returns signing secrets. Requires "ingest.write".',
      inputSchema: toolInputSchema({
        action: z.enum(['update', 'enable', 'disable']).describe('Operation: update, enable, or disable.'),
        hook_endpoint_id: z.string().min(1).describe('Hook endpoint id (from list_hook_endpoints).'),
        name: z.string().optional().describe('New display name (required for update).'),
        signature_header_name: z.string().optional().describe('Optional HTTP header name carrying the HMAC signature (for update).'),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'manage_hook_endpoint', async (args: any) =>
      run('ingest.write', args, async (a: { action: 'update' | 'enable' | 'disable'; hook_endpoint_id: string; name?: string; signature_header_name?: string }) => {
        if (a.action === 'enable') {
          const endpoint = await enableHookEndpoint({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            hookEndpointId: a.hook_endpoint_id,
            enabledByUserId: actorId(auth),
          });
          return textResult({ endpoint: serializeHookEndpointSafe(endpoint) });
        }
        if (a.action === 'disable') {
          const endpoint = await disableHookEndpoint({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            hookEndpointId: a.hook_endpoint_id,
            disabledByUserId: actorId(auth),
          });
          return textResult({ endpoint: serializeHookEndpointSafe(endpoint) });
        }
        if (!a.name?.trim()) return errorResult('name is required for action "update".');
        const endpoint = await updateHookEndpoint({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          hookEndpointId: a.hook_endpoint_id,
          name: a.name.trim(),
          ...(a.signature_header_name !== undefined ? { signatureHeaderName: a.signature_header_name } : {}),
          actorUserId: actorId(auth),
        });
        return textResult({ endpoint: serializeHookEndpointSafe(endpoint) });
      }),
    ),
  );

  server.registerTool(
    'list_hook_deliveries',
    {
      title: 'Inspect or triage inbound webhook deliveries',
      description:
        'Lists inbound webhook deliveries, gets one delivery payload in full, or marks a delivery as "reviewed" or "discarded". Requires "ingest.write".',
      inputSchema: toolInputSchema({
        action: z.enum(['list', 'get', 'mark_reviewed', 'discard']).optional().describe('Operation: list (default), get, mark_reviewed, or discard.'),
        delivery_id: z.string().optional().describe('Hook delivery id (required for get, mark_reviewed, discard).'),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'list_hook_deliveries', async (args: any) =>
      run('ingest.write', args, async (a: { action?: 'list' | 'get' | 'mark_reviewed' | 'discard'; delivery_id?: string }) => {
        const action = a.action ?? 'list';
        if (action === 'list') {
          const deliveries = await listHookDeliveriesForProject(auth.organizationId, auth.projectId);
          return textResult({ deliveries });
        }
        if (!a.delivery_id?.trim()) return errorResult(`delivery_id is required for action "${action}".`);
        if (action === 'get') {
          const delivery = await getHookDeliveryForProject(auth.organizationId, auth.projectId, a.delivery_id.trim());
          return textResult({ delivery });
        }
        const status = action === 'mark_reviewed' ? 'reviewed' : 'discarded';
        const delivery = await setHookDeliveryStatus({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          hookDeliveryId: a.delivery_id.trim(),
          status,
          actedByUserId: actorId(auth),
        });
        return textResult({ delivery });
      }),
    ),
  );

  server.registerTool(
    'list_field_mappings',
    {
      title: 'List webhook-to-schema field mappings',
      description: 'Lists every webhook field mapping rule set configured for this project. Requires "ingest.write".',
      inputSchema: toolInputSchema({}),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'list_field_mappings', async (args: any) =>
      run('ingest.write', args, async () => {
        const mappings = await listFieldMappingsForProject(auth.organizationId, auth.projectId);
        return textResult({ mappings });
      }),
    ),
  );

  server.registerTool(
    'manage_field_mapping',
    {
      title: 'Create, edit, test, suggest, or apply field mappings',
      description:
        'Full webhook field-mapping lifecycle: create, update, enable, disable, suggest rules from a sample JSON payload, test_run against a sample or delivery, or apply_to_delivery. Requires "ingest.write".',
      inputSchema: toolInputSchema({
        action: z.enum(['create', 'update', 'enable', 'disable', 'suggest', 'test_run', 'apply_to_delivery']).describe('Operation to perform.'),
        field_mapping_id: z.string().optional().describe('Mapping id (required for update, enable, disable, apply_to_delivery; optional for test_run).'),
        hook_endpoint_id: z.string().optional().describe('Optional associated hook endpoint id when creating a mapping.'),
        name: z.string().optional().describe('Display name for the mapping (required for create and update).'),
        kind: z.enum(['event', 'entity', 'measure']).optional().describe('Target schema kind (required for create, suggest, or draft test_run).'),
        schema_name: z.string().optional().describe('Target registered schema name (required for create, update, suggest, or draft test_run).'),
        rules: z.array(mappingRuleShape).optional().describe('Array of mapping rules ({ targetField, transform, sourcePath?, castType?, template?, staticValue? }).'),
        sample_payload: z.string().optional().describe('JSON string sample payload (for suggest or test_run without hook_delivery_id).'),
        hook_delivery_id: z.string().optional().describe('Hook delivery id (for test_run or apply_to_delivery).'),
        environment: z.string().optional().describe('Optional target environment name or id for create (API keys use their bound environment).'),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'manage_field_mapping', async (args: any) =>
      run('ingest.write', args, async (a: any) => {
        if (a.action === 'create') {
          if (!a.name?.trim() || !a.kind || !a.schema_name?.trim() || !Array.isArray(a.rules)) {
            return errorResult('name, kind, schema_name, and rules are required for action "create".');
          }
          const resolvedEnv = await resolveTargetEnvironment(auth, a.environment);
          if ('error' in resolvedEnv) return resolvedEnv.error;
          const mapping = await createFieldMapping({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            environmentId: resolvedEnv.environmentId,
            ...(a.hook_endpoint_id ? { hookEndpointId: a.hook_endpoint_id } : {}),
            name: a.name.trim(),
            kind: a.kind,
            schemaName: a.schema_name.trim(),
            rules: a.rules as MappingRuleInput[],
            createdByUserId: actorId(auth),
          });
          return textResult({ mapping });
        }
        if (a.action === 'update') {
          if (!a.field_mapping_id?.trim() || !a.name?.trim() || !a.schema_name?.trim() || !Array.isArray(a.rules)) {
            return errorResult('field_mapping_id, name, schema_name, and rules are required for action "update".');
          }
          const mapping = await updateFieldMapping({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            fieldMappingId: a.field_mapping_id.trim(),
            name: a.name.trim(),
            schemaName: a.schema_name.trim(),
            rules: a.rules as MappingRuleInput[],
            actorUserId: actorId(auth),
          });
          return textResult({ mapping });
        }
        if (a.action === 'enable') {
          if (!a.field_mapping_id?.trim()) return errorResult('field_mapping_id is required for action "enable".');
          const mapping = await enableFieldMapping({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            fieldMappingId: a.field_mapping_id.trim(),
            enabledByUserId: actorId(auth),
          });
          return textResult({ mapping });
        }
        if (a.action === 'disable') {
          if (!a.field_mapping_id?.trim()) return errorResult('field_mapping_id is required for action "disable".');
          const mapping = await disableFieldMapping({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            fieldMappingId: a.field_mapping_id.trim(),
            disabledByUserId: actorId(auth),
          });
          return textResult({ mapping });
        }
        if (a.action === 'suggest') {
          if (!a.kind || !a.schema_name?.trim() || typeof a.sample_payload !== 'string') {
            return errorResult('kind, schema_name, and sample_payload JSON string are required for action "suggest".');
          }
          const suggestion = await suggestFieldMappingRules({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            kind: a.kind,
            schemaName: a.schema_name.trim(),
            samplePayload: a.sample_payload,
          });
          return textResult({ suggestion });
        }
        if (a.action === 'test_run') {
          const result = await testRunFieldMapping({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            ...(a.field_mapping_id ? { fieldMappingId: a.field_mapping_id } : {}),
            ...(a.kind ? { kind: a.kind } : {}),
            ...(a.rules ? { rules: a.rules as MappingRuleInput[] } : {}),
            ...(a.schema_name ? { schemaName: a.schema_name } : {}),
            ...(a.sample_payload !== undefined ? { samplePayload: a.sample_payload } : {}),
            ...(a.hook_delivery_id ? { hookDeliveryId: a.hook_delivery_id } : {}),
          });
          return textResult({ result });
        }
        if (!a.field_mapping_id?.trim() || !a.hook_delivery_id?.trim()) {
          return errorResult('field_mapping_id and hook_delivery_id are required for action "apply_to_delivery".');
        }
        const applied = await applyFieldMappingToDelivery({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          fieldMappingId: a.field_mapping_id.trim(),
          hookDeliveryId: a.hook_delivery_id.trim(),
          actorId: actorId(auth),
        });
        return textResult({ applied });
      }),
    ),
  );

  server.registerTool(
    'list_quarantined_records',
    {
      title: 'List quarantined ingest records',
      description: 'Lists recent ingest records rejected to quarantine with validation error reasons. Requires "ingest.write".',
      inputSchema: toolInputSchema({
        limit: z.number().int().min(1).max(200).optional().describe('Maximum quarantined records to return (default 50).'),
        environment: z.string().optional().describe('Optional environment filter; API keys are scoped to their bound environment.'),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'list_quarantined_records', async (args: any) =>
      run('ingest.write', args, async (a: { limit?: number; environment?: string }) => {
        const envId = a.environment || auth.environmentId ? await resolveTargetEnvironment(auth, a.environment) : null;
        if (envId && 'error' in envId) return envId.error;
        const records = await listQuarantinedRecordsForProject(
          auth.organizationId,
          auth.projectId,
          a.limit ?? 50,
          envId ? envId.environmentId : undefined,
        );
        return textResult({ count: records.length, records });
      }),
    ),
  );

  server.registerTool(
    'resolve_quarantined_record',
    {
      title: 'Replay or dismiss a quarantined record',
      description: 'Replays a fixed/schema-updated quarantined record back through ingest ("replay") or dismisses it ("dismiss"). Requires "ingest.write".',
      inputSchema: toolInputSchema({
        action: z.enum(['replay', 'dismiss']).describe('Operation: replay or dismiss.'),
        quarantined_record_id: z.string().min(1).describe('Quarantined record id (from list_quarantined_records).'),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'resolve_quarantined_record', async (args: any) =>
      run('ingest.write', args, async (a: { action: 'replay' | 'dismiss'; quarantined_record_id: string }) => {
        const result =
          a.action === 'replay'
            ? await replayQuarantinedRecord(auth.organizationId, auth.projectId, a.quarantined_record_id, actorId(auth))
            : await dismissQuarantinedRecord(auth.organizationId, auth.projectId, a.quarantined_record_id, actorId(auth));
        return textResult({ result });
      }),
    ),
  );

  server.registerTool(
    'get_pipeline_status',
    {
      title: 'Get ingest pipeline queue, failures, and warehouse freshness',
      description: 'Inspects queued and failed pipeline messages plus warehouse model freshness for this project. Requires "ingest.write".',
      inputSchema: toolInputSchema({
        limit: z.number().int().min(1).max(200).optional().describe('Maximum queued/failed messages per bucket (default 50).'),
        environment: z.string().optional().describe('Optional environment filter; API keys are scoped to their bound environment.'),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'get_pipeline_status', async (args: any) =>
      run('ingest.write', args, async (a: { limit?: number; environment?: string }) => {
        const envId = a.environment || auth.environmentId ? await resolveTargetEnvironment(auth, a.environment) : null;
        if (envId && 'error' in envId) return envId.error;
        const [queued, failed, freshness] = await Promise.all([
          listQueuedPipelineMessagesForProject(auth.organizationId, auth.projectId, a.limit ?? 50, envId ? envId.environmentId : undefined),
          listFailedPipelineMessagesForProject(auth.organizationId, auth.projectId, a.limit ?? 50, envId ? envId.environmentId : undefined),
          getWarehouseFreshnessForProject({ organizationId: auth.organizationId, projectId: auth.projectId }),
        ]);
        return textResult({
          queued_count: queued.length,
          failed_count: failed.length,
          queued,
          failed,
          freshness,
        });
      }),
    ),
  );

  server.registerTool(
    'recover_pipeline_messages',
    {
      title: 'Sweep queued or replay failed pipeline messages',
      description: 'Drains queued pipeline messages ("sweep_queued") or replays dead-lettered failed messages ("replay_failed") to the warehouse. Requires "ingest.write".',
      inputSchema: toolInputSchema({
        action: z.enum(['sweep_queued', 'replay_failed']).describe('Operation: sweep_queued or replay_failed.'),
        limit: z.number().int().min(1).max(500).optional().describe('Maximum messages to process in this batch (default 100).'),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'recover_pipeline_messages', async (args: any) =>
      run('ingest.write', args, async (a: { action: 'sweep_queued' | 'replay_failed'; limit?: number }) => {
        const result =
          a.action === 'sweep_queued'
            ? await sweepQueuedPipelineMessagesForProject(auth.organizationId, auth.projectId, a.limit ?? 100, undefined, actorId(auth))
            : await replayFailedPipelineMessagesForProject(auth.organizationId, auth.projectId, a.limit ?? 100, undefined, actorId(auth));
        return textResult({ result });
      }),
    ),
  );

  server.registerTool(
    'list_orchestration_runs',
    {
      title: 'List dbt transformation & warehouse orchestration runs',
      description: 'Lists recent dbt/warehouse transformation orchestration runs and current warehouse table freshness. Requires "ingest.write".',
      inputSchema: toolInputSchema({
        limit: z.number().int().min(1).max(100).optional().describe('Maximum runs to return (default 25).'),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'list_orchestration_runs', async (args: any) =>
      run('ingest.write', args, async (a: { limit?: number }) => {
        const [runs, freshness] = await Promise.all([
          listOrchestrationRunsForProject(auth.organizationId, auth.projectId, a.limit ?? 25),
          getWarehouseFreshnessForProject({ organizationId: auth.organizationId, projectId: auth.projectId }),
        ]);
        return textResult({ runs, freshness });
      }),
    ),
  );

  server.registerTool(
    'trigger_orchestration_run',
    {
      title: 'Trigger a warehouse transformation run',
      description: 'Manually triggers a transformation orchestration run so newly landed raw records materialize into queryable marts. Requires "ingest.write".',
      inputSchema: toolInputSchema({}),
      annotations: WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'trigger_orchestration_run', async (args: any) =>
      run('ingest.write', args, async () => {
        const runResult = await triggerOrchestrationRun({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          triggeredByUserId: actorId(auth),
        });
        return textResult({ run: runResult });
      }),
    ),
  );

  server.registerTool(
    'sync_schema_marts',
    {
      title: 'Sync schema mart views and touchpoint schema',
      description: 'Syncs warehouse mart views for all active schemas in this project and optionally registers the standard touchpoint capture schema. Requires "schema.write".',
      inputSchema: toolInputSchema({
        ensure_touchpoint_schema: z.boolean().optional().describe('Set true to ensure the standard ad touchpoint schema is also registered in this project.'),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'sync_schema_marts', async (args: any) =>
      run('schema.write', args, async (a: { ensure_touchpoint_schema?: boolean }) => {
        const touchpoint = a.ensure_touchpoint_schema === true
          ? await ensureTouchpointSchemaRegistered({
              organizationId: auth.organizationId,
              projectId: auth.projectId,
              createdByUserId: actorId(auth),
            })
          : null;
        const martSync = await syncAllSchemaMartViewsForProject(auth.organizationId, auth.projectId);
        return textResult({ mart_sync: martSync, touchpoint_schema: touchpoint });
      }),
    ),
  );

  // ── Plugins, Source Runs, Meta Lookalikes & Connections ───────────────────────────────────────

  server.registerTool(
    'list_plugins',
    {
      title: 'List project plugins, org manifests, and built-in packs',
      description: 'Lists installed plugins on this project, registered org manifests, and built-in metric packs available to install. Requires "plugin.install" (OAuth human only).',
      inputSchema: toolInputSchema({}),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'list_plugins', async (args: any) =>
      run('plugin.install', args, async () => {
        const [installs, manifests] = await Promise.all([
          listPluginInstallsForProject(auth.organizationId, auth.projectId),
          listPluginManifestsForOrg(auth.organizationId),
        ]);
        return textResult({
          installs,
          org_manifests: manifests.map((m) => ({ plugin_id: m.plugin_id, version: m.version, type: m.type, display_name: m.display_name, scopes: m.scopes })),
          builtin_metric_packs: listBuiltinMetricPacks(),
        });
      }),
    ),
  );

  server.registerTool(
    'manage_plugin',
    {
      title: 'Register manifest, install, configure, toggle, or uninstall plugins',
      description:
        'Full plugin lifecycle: register_manifest (org YAML), install_builtin_pack, install (org manifest with consented_scopes), update_config, enable, disable, or uninstall. Requires "plugin.install" (OAuth human only).',
      inputSchema: toolInputSchema({
        action: z.enum(['register_manifest', 'install_builtin_pack', 'install', 'update_config', 'enable', 'disable', 'uninstall']).describe('Operation to perform.'),
        manifest_yaml: z.string().optional().describe('Plugin manifest YAML string (for register_manifest).'),
        plugin_id: z.string().optional().describe('Plugin id (for install_builtin_pack or install).'),
        version: z.string().optional().describe('Manifest version (for install).'),
        consented_scopes: z.array(z.string()).optional().describe('Exact manifest scopes consented by the admin (for install).'),
        config: z.record(z.unknown()).optional().describe('Non-secret plugin configuration object (for install or update_config).'),
        install_id: z.string().optional().describe('Installed plugin id (for update_config, enable, disable, uninstall).'),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'manage_plugin', async (args: any) =>
      run('plugin.install', args, async (a: any) => {
        if (a.action === 'register_manifest') {
          if (!a.manifest_yaml?.trim()) return errorResult('manifest_yaml is required for action "register_manifest".');
          const manifest = await registerPluginManifest({
            organizationId: auth.organizationId,
            manifestYaml: a.manifest_yaml,
            registeredByUserId: actorId(auth),
          });
          return textResult({ manifest });
        }
        if (a.action === 'install_builtin_pack') {
          if (!a.plugin_id?.trim()) return errorResult('plugin_id is required for action "install_builtin_pack".');
          const install = await installBuiltinMetricPack({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            pluginId: a.plugin_id.trim(),
            installedByUserId: actorId(auth),
          });
          return textResult({ install });
        }
        if (a.action === 'install') {
          if (!a.plugin_id?.trim() || !a.version?.trim() || !Array.isArray(a.consented_scopes)) {
            return errorResult('plugin_id, version, and consented_scopes are required for action "install".');
          }
          const install = await installPlugin({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            pluginId: a.plugin_id.trim(),
            version: a.version.trim(),
            consentedScopes: a.consented_scopes,
            config: a.config ?? {},
            installedByUserId: actorId(auth),
          });
          return textResult({ install });
        }
        if (!a.install_id?.trim()) return errorResult(`install_id is required for action "${a.action}".`);
        if (a.action === 'update_config') {
          const install = await updatePluginInstallConfig({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            installId: a.install_id.trim(),
            config: a.config ?? {},
            performedByUserId: actorId(auth),
          });
          return textResult({ install });
        }
        if (a.action === 'enable') {
          return textResult({ install: await enablePlugin({ organizationId: auth.organizationId, projectId: auth.projectId, installId: a.install_id.trim(), performedByUserId: actorId(auth) }) });
        }
        if (a.action === 'disable') {
          return textResult({ install: await disablePlugin({ organizationId: auth.organizationId, projectId: auth.projectId, installId: a.install_id.trim(), performedByUserId: actorId(auth) }) });
        }
        return textResult({ install: await uninstallPlugin({ organizationId: auth.organizationId, projectId: auth.projectId, installId: a.install_id.trim(), performedByUserId: actorId(auth) }) });
      }),
    ),
  );

  server.registerTool(
    'run_source_plugin',
    {
      title: 'Run a source plugin or manage Meta lookalike audiences',
      description:
        'Triggers a live source-plugin data sync ("run"), lists run history ("list_runs"), creates a Meta lookalike audience ("create_meta_lookalike"), or lists created lookalike audiences. Requires "plugin.install" (OAuth human only).',
      inputSchema: toolInputSchema({
        action: z.enum(['run', 'list_runs', 'create_meta_lookalike', 'list_meta_lookalikes']).describe('Operation to perform.'),
        install_id: z.string().min(1).describe('Plugin install id (from list_plugins).'),
        environment: z.string().optional().describe('Optional environment for "run" (defaults to prod).'),
        limit: z.number().int().min(1).max(100).optional().describe('Maximum runs/audiences to list (default 25).'),
        name: z.string().optional().describe('For create_meta_lookalike: audience display name.'),
        country: z.string().optional().describe('For create_meta_lookalike: ISO-3166 alpha-2 country code (e.g. "US", "IL").'),
        ratio: z.number().min(0.01).max(0.2).optional().describe('For create_meta_lookalike: similarity ratio 0.01-0.20.'),
      }),
      annotations: EXTERNAL_WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'run_source_plugin', async (args: any) =>
      run('plugin.install', args, async (a: any) => {
        if (a.action === 'list_runs') {
          const runs = await listSourcePluginRunsForInstall(auth.organizationId, auth.projectId, a.install_id, a.limit ?? 25);
          return textResult({ runs });
        }
        if (a.action === 'list_meta_lookalikes') {
          const audiences = await listMetaLookalikeAudiencesForInstall(auth.organizationId, auth.projectId, a.install_id, a.limit ?? 25);
          return textResult({ audiences });
        }
        const kms = resolveKmsBestEffort();
        if (a.action === 'create_meta_lookalike') {
          if (!kms) return errorResult('Vault KMS is not configured for live Meta audience creation.');
          if (!a.name?.trim() || !a.country?.trim() || typeof a.ratio !== 'number') {
            return errorResult('name, country, and ratio (0.01-0.20) are required for action "create_meta_lookalike".');
          }
          const result = await createMetaLookalikeAudience({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            installId: a.install_id,
            name: a.name.trim(),
            country: a.country.trim().toUpperCase(),
            ratio: a.ratio,
            createdByUserId: actorId(auth),
            kms,
          });
          return textResult({ result });
        }
        const resolvedEnv = await resolveTargetEnvironment(auth, a.environment);
        if ('error' in resolvedEnv) return resolvedEnv.error;
        const runResult = await runSourcePluginInstall({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          environmentId: resolvedEnv.environmentId,
          installId: a.install_id,
          triggeredByUserId: actorId(auth),
          ...(kms ? { kms } : {}),
        });
        return textResult({ run: runResult });
      }),
    ),
  );

  server.registerTool(
    'list_ad_connections',
    {
      title: 'List project ad-platform connections and export readiness',
      description: 'Lists ad-platform export readiness (Meta, YouTube, Google Ads) and active project credential attachments (never exposes secrets or other projects). Requires "mcp.read".',
      inputSchema: toolInputSchema({}),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'list_ad_connections', async () => {
      const [destinations, attachments] = await Promise.all([
        resolveAdStudioExportDestinations(auth.organizationId, auth.projectId),
        listActiveAttachmentsForProject(auth.organizationId, auth.projectId),
      ]);
      const credentialAttachments = attachments
        .filter((att) => att.resource_kind === 'credential')
        .map((att) => ({
          attachment_id: att.id,
          credential_id: att.resource_id,
          status: att.status,
          scope_selection: att.scope_selection ?? [],
          write_tier: att.write_tier ?? 'read',
          decided_at: att.decided_at ?? null,
        }));
      return textResult({ export_destinations: destinations, credential_attachments: credentialAttachments });
    }),
  );

  server.registerTool(
    'check_ad_connection',
    {
      title: 'Run live health check on an org ad-platform credential',
      description: 'Verifies live token connectivity and account metadata for a shared Meta, Google Ads, or YouTube credential. Never exposes secrets. Requires "resources.manage" (OAuth human only).',
      inputSchema: toolInputSchema({
        credential_id: z.string().min(1).describe('Shared credential id to verify against the ad platform.'),
      }),
      annotations: EXTERNAL_READ_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'check_ad_connection', async (args: any) =>
      run('resources.manage', args, async (a: { credential_id: string }) => {
        const kms = resolveKmsBestEffort();
        if (!kms) return errorResult('Vault KMS is not configured for live connection verification.');
        const result = await checkAdPlatformConnection({
          organizationId: auth.organizationId,
          credentialId: a.credential_id,
          actorId: actorId(auth),
          kms,
        });
        return textResult({ credential: sanitizeCredential(result.credential), check: result.check });
      }),
    ),
  );

  // ── Onboarding & Project Settings ─────────────────────────────────────────────────────────────

  server.registerTool(
    'get_onboarding_state',
    {
      title: 'Get project onboarding checklist and metric packs',
      description: 'Returns the project onboarding wizard state (selected pack, source connected, confirmed funnel steps, completion timestamp) and available starter metric packs. Requires "project.manage" (OAuth human only).',
      inputSchema: toolInputSchema({}),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'get_onboarding_state', async (args: any) =>
      run('project.manage', args, async () => {
        const [state, funnelSteps] = await Promise.all([
          getOnboardingState(auth.organizationId, auth.projectId),
          getConfirmedFunnelSteps(auth.organizationId, auth.projectId),
        ]);
        return textResult({
          state,
          confirmed_funnel_steps: funnelSteps,
          available_metric_packs: listOnboardingMetricPacks(),
        });
      }),
    ),
  );

  server.registerTool(
    'update_onboarding',
    {
      title: 'Advance or complete project onboarding',
      description: 'Advances project onboarding: select_metric_pack, mark_source_connected, or complete. Requires "project.manage" (OAuth human only).',
      inputSchema: toolInputSchema({
        action: z.enum(['select_metric_pack', 'mark_source_connected', 'complete']).describe('Onboarding step to update.'),
        pack_key: z.string().optional().describe('For select_metric_pack: starter pack key (e.g. "saas", "ecommerce", or "custom").'),
        method: z.enum(['plugin', 'ingest_key']).optional().describe('For mark_source_connected: connection method ("plugin" or "ingest_key").'),
        plugin_id: z.string().optional().describe('For mark_source_connected when method="plugin": plugin id connected.'),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'update_onboarding', async (args: any) =>
      run('project.manage', args, async (a: { action: 'select_metric_pack' | 'mark_source_connected' | 'complete'; pack_key?: string; method?: OnboardingSourceConnectionMethod; plugin_id?: string }) => {
        if (a.action === 'select_metric_pack') {
          if (!a.pack_key?.trim()) return errorResult('pack_key is required for action "select_metric_pack".');
          const state = await selectOnboardingMetricPack({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            userId: actorId(auth),
            packKey: a.pack_key.trim() as OnboardingPackKey,
          });
          return textResult({ state });
        }
        if (a.action === 'mark_source_connected') {
          if (!a.method) return errorResult('method ("plugin" or "ingest_key") is required for action "mark_source_connected".');
          const state = await markOnboardingSourceConnected({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            userId: actorId(auth),
            method: a.method,
            ...(a.plugin_id ? { pluginId: a.plugin_id } : {}),
          });
          return textResult({ state });
        }
        const state = await completeOnboarding({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          userId: actorId(auth),
        });
        return textResult({ state });
      }),
    ),
  );

  server.registerTool(
    'get_project_settings',
    {
      title: 'Get project metadata, environments, funnel, and replay template',
      description: 'Returns the current project\'s metadata (name, vertical, currency, timezone, archived status), environments, confirmed funnel steps, and session-replay URL template. Requires "mcp.read".',
      inputSchema: toolInputSchema({}),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'get_project_settings', async () => {
      const [projects, environments, funnelSteps] = await Promise.all([
        listOrgProjects(auth.organizationId, { includeArchived: true }),
        listEnvironmentsForProject(auth.organizationId, auth.projectId),
        getConfirmedFunnelSteps(auth.organizationId, auth.projectId),
      ]);
      const project = projects.find((p) => p.id === auth.projectId);
      if (!project) return errorResult('Project not found.');
      return textResult({
        project: {
          id: project.id,
          name: project.name,
          vertical: project.vertical ?? null,
          currency: project.currency ?? 'USD',
          timezone: project.timezone ?? 'UTC',
          session_replay_url_template: project.session_replay_url_template ?? null,
          archived_at: project.archived_at ?? null,
        },
        environments: environments.map((e) => ({ id: e.id, name: e.name })),
        funnel_steps: funnelSteps,
      });
    }),
  );

  server.registerTool(
    'set_session_replay_template',
    {
      title: 'Set or clear the project session-replay URL template',
      description: 'Sets or clears the http(s) deep-link URL template used on landing-page rows to open session recordings (e.g. with "{landing_page}"). Pass empty string to clear. Requires "project.manage" (OAuth human only).',
      inputSchema: toolInputSchema({
        template: z.string().describe('Http(s) URL template (optionally containing {landing_page}), or "" to clear it.'),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'set_session_replay_template', async (args: any) =>
      run('project.manage', args, async (a: { template: string }) => {
        const project = await setProjectSessionReplayUrlTemplate({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          template: a.template,
          setByUserId: actorId(auth),
        });
        return textResult({ session_replay_url_template: project.session_replay_url_template ?? null });
      }),
    ),
  );

  // ── Organization People, Project Resources & Shared Library ───────────────────────────────────

  server.registerTool(
    'list_org_people',
    {
      title: 'List organization people directory',
      description: 'Lists people in the organization directory (used for assigning goals, segments, and rep collections). Requires "mcp.read".',
      inputSchema: toolInputSchema({
        include_archived: z.boolean().optional().describe('Set true to include archived people (default false).'),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'list_org_people', async (args: any) => {
      const a = args as { include_archived?: boolean };
      const people = await listOrgPeople(auth.organizationId);
      const visible = a.include_archived === true ? people : people.filter((p) => !p.archived_at);
      return textResult({
        people: visible.map((p) => ({ id: p.id, name: p.name, email: p.email ?? null, title: p.title ?? null, archived_at: p.archived_at ?? null })),
      });
    }),
  );

  server.registerTool(
    'list_project_resources',
    {
      title: 'List resources attached to this project',
      description: 'Lists credentials, templates, and people attachments requested or approved for this project (scoped strictly to this project). Requires "mcp.read".',
      inputSchema: toolInputSchema({}),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'list_project_resources', async () => {
      const attachments = await listAttachmentsForProject(auth.organizationId, auth.projectId);
      return textResult({ attachments });
    }),
  );

  server.registerTool(
    'request_resource_attachment',
    {
      title: 'Request attaching an org resource to this project',
      description: 'Submits a pending request to attach an org shared credential (with scope_selection), template, or person to this project. Requires "project.manage" (OAuth human only).',
      inputSchema: toolInputSchema({
        resource_kind: z.enum(['credential', 'template', 'person']).describe('Kind of org resource to request.'),
        resource_id: z.string().min(1).describe('Resource id in the org library.'),
        scope_selection: z.array(z.string()).optional().describe('Required when resource_kind is "credential": subset of ad account/scope ids requested.'),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'request_resource_attachment', async (args: any) =>
      run('project.manage', args, async (a: { resource_kind: ResourceKind; resource_id: string; scope_selection?: string[] }) => {
        const attachment = await requestResourceAttachment({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          resourceKind: a.resource_kind,
          resourceId: a.resource_id,
          requestedByUserId: actorId(auth),
          ...(a.scope_selection ? { scopeSelection: a.scope_selection } : {}),
        });
        return textResult({ attachment });
      }),
    ),
  );

  server.registerTool(
    'manage_org_resource_library',
    {
      title: 'Manage org people, templates, and resource approvals',
      description:
        'Org resource admin tool: list_all (sanitized, never exposes secrets), manage people/templates (create/update/archive/unarchive), list_pending_attachments, push_attachment, decide_attachment (approve/reject), detach_attachment, or set_write_tier ("read"|"optimize"|"manage"). Requires "resources.manage" (OAuth human only).',
      inputSchema: toolInputSchema({
        action: z
          .enum([
            'list_all',
            'create_person',
            'update_person',
            'archive_person',
            'unarchive_person',
            'create_template',
            'update_template',
            'archive_template',
            'unarchive_template',
            'list_pending_attachments',
            'push_attachment',
            'decide_attachment',
            'detach_attachment',
            'set_write_tier',
          ])
          .describe('Resource-library operation to perform.'),
        person_id: z.string().optional().describe('Person id (for update/archive/unarchive_person).'),
        name: z.string().optional().describe('Name (for create/update person or template).'),
        email: z.string().optional().describe('Optional email (for create/update_person).'),
        title: z.string().optional().describe('Optional title/role (for create/update_person).'),
        photo_url: z.string().optional().describe('Optional photo URL (for create/update_person).'),
        template_id: z.string().optional().describe('Template id (for update/archive/unarchive_template).'),
        template_type: z.enum(['metric_definition', 'schema', 'dashboard', 'guardrail_policy']).optional().describe('Template type (for create_template).'),
        config: z.record(z.unknown()).optional().describe('Template JSON config object (for create/update_template).'),
        attachment_id: z.string().optional().describe('Attachment id (for decide_attachment, detach_attachment, set_write_tier).'),
        resource_kind: z.enum(['credential', 'template', 'person']).optional().describe('Resource kind (for push_attachment).'),
        resource_id: z.string().optional().describe('Resource id (for push_attachment).'),
        scope_selection: z.array(z.string()).optional().describe('Ad account/scope subset when pushing a credential attachment.'),
        approve: z.boolean().optional().describe('For decide_attachment: true approves, false rejects.'),
        write_tier: z.enum(['read', 'optimize', 'manage']).optional().describe('For set_write_tier: allowed automation tier on an approved credential attachment.'),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'manage_org_resource_library', async (args: any) =>
      run('resources.manage', args, async (a: any) => {
        if (a.action === 'list_all') {
          const [people, templates, credentials, pendingAttachments] = await Promise.all([
            listOrgPeople(auth.organizationId),
            listResourceTemplates(auth.organizationId),
            listSharedCredentials(auth.organizationId),
            listPendingAttachmentsForOrg(auth.organizationId),
          ]);
          return textResult({
            people,
            templates,
            credentials: credentials.map(sanitizeCredential),
            pending_attachments: pendingAttachments,
          });
        }
        if (a.action === 'list_pending_attachments') {
          return textResult({ pending_attachments: await listPendingAttachmentsForOrg(auth.organizationId) });
        }
        if (a.action === 'create_person') {
          if (!a.name?.trim()) return errorResult('name is required for create_person.');
          return textResult({
            person: await createOrgPerson({
              organizationId: auth.organizationId,
              name: a.name.trim(),
              ...(a.email ? { email: a.email } : {}),
              ...(a.title ? { title: a.title } : {}),
              ...(a.photo_url ? { photoUrl: a.photo_url } : {}),
              createdByUserId: actorId(auth),
            }),
          });
        }
        if (a.action === 'update_person') {
          if (!a.person_id?.trim() || !a.name?.trim()) return errorResult('person_id and name are required for update_person.');
          return textResult({
            person: await updateOrgPerson({
              organizationId: auth.organizationId,
              personId: a.person_id.trim(),
              name: a.name.trim(),
              ...(a.email !== undefined ? { email: a.email } : {}),
              ...(a.title !== undefined ? { title: a.title } : {}),
              ...(a.photo_url !== undefined ? { photoUrl: a.photo_url } : {}),
              actorId: actorId(auth),
            }),
          });
        }
        if (a.action === 'archive_person') {
          if (!a.person_id?.trim()) return errorResult('person_id is required for archive_person.');
          return textResult({ person: await archiveOrgPerson({ organizationId: auth.organizationId, personId: a.person_id.trim(), archivedByUserId: actorId(auth) }) });
        }
        if (a.action === 'unarchive_person') {
          if (!a.person_id?.trim()) return errorResult('person_id is required for unarchive_person.');
          return textResult({ person: await unarchiveOrgPerson({ organizationId: auth.organizationId, personId: a.person_id.trim(), unarchivedByUserId: actorId(auth) }) });
        }
        if (a.action === 'create_template') {
          if (!a.name?.trim() || !a.template_type) return errorResult('name and template_type are required for create_template.');
          return textResult({
            template: await createResourceTemplate({
              organizationId: auth.organizationId,
              name: a.name.trim(),
              type: a.template_type as ResourceTemplateType,
              ...(a.config ? { config: a.config } : {}),
              createdByUserId: actorId(auth),
            }),
          });
        }
        if (a.action === 'update_template') {
          if (!a.template_id?.trim() || !a.name?.trim()) return errorResult('template_id and name are required for update_template.');
          return textResult({
            template: await updateResourceTemplate({
              organizationId: auth.organizationId,
              templateId: a.template_id.trim(),
              name: a.name.trim(),
              ...(a.config ? { config: a.config } : {}),
              actorId: actorId(auth),
            }),
          });
        }
        if (a.action === 'archive_template') {
          if (!a.template_id?.trim()) return errorResult('template_id is required for archive_template.');
          return textResult({ template: await archiveResourceTemplate({ organizationId: auth.organizationId, templateId: a.template_id.trim(), archivedByUserId: actorId(auth) }) });
        }
        if (a.action === 'unarchive_template') {
          if (!a.template_id?.trim()) return errorResult('template_id is required for unarchive_template.');
          return textResult({ template: await unarchiveResourceTemplate({ organizationId: auth.organizationId, templateId: a.template_id.trim(), unarchivedByUserId: actorId(auth) }) });
        }
        if (a.action === 'push_attachment') {
          if (!a.resource_kind || !a.resource_id?.trim()) return errorResult('resource_kind and resource_id are required for push_attachment.');
          return textResult({
            attachment: await pushResourceAttachment({
              organizationId: auth.organizationId,
              projectId: auth.projectId,
              resourceKind: a.resource_kind as ResourceKind,
              resourceId: a.resource_id.trim(),
              pushedByUserId: actorId(auth),
              ...(a.scope_selection ? { scopeSelection: a.scope_selection } : {}),
            }),
          });
        }
        if (!a.attachment_id?.trim()) return errorResult(`attachment_id is required for action "${a.action}".`);
        if (a.action === 'decide_attachment') {
          if (typeof a.approve !== 'boolean') return errorResult('approve boolean is required for decide_attachment.');
          return textResult({
            attachment: await decideResourceAttachment({
              organizationId: auth.organizationId,
              attachmentId: a.attachment_id.trim(),
              decidedByUserId: actorId(auth),
              approve: a.approve,
            }),
          });
        }
        if (a.action === 'detach_attachment') {
          return textResult({ attachment: await detachResource({ organizationId: auth.organizationId, attachmentId: a.attachment_id.trim(), actorId: actorId(auth) }) });
        }
        if (!a.write_tier) return errorResult('write_tier ("read" | "optimize" | "manage") is required for set_write_tier.');
        return textResult({
          attachment: await setResourceAttachmentWriteTier({
            organizationId: auth.organizationId,
            attachmentId: a.attachment_id.trim(),
            tier: a.write_tier as ConnectionWriteTier,
            actorId: actorId(auth),
          }),
        });
      }),
    ),
  );

  // ── Keys & MCP Grants, Team Members, Cost Guardrails, Audit Log, TV Pairings ──────────────────

  server.registerTool(
    'manage_api_keys_and_grants',
    {
      title: 'Inspect, rename, configure, or revoke API keys and MCP grants',
      description:
        'Lists API keys and MCP OAuth grants for this project, renames an API key, updates publishable-key allowed origins, or revokes a key/grant. Never exposes raw key secrets or hashes and never mints keys. Requires "keys.manage" (OAuth human only).',
      inputSchema: toolInputSchema({
        action: z.enum(['list_keys', 'rename_key', 'set_allowed_origins', 'revoke_key', 'list_mcp_grants', 'revoke_mcp_grant']).describe('Operation to perform.'),
        api_key_id: z.string().optional().describe('API key id (required for rename_key, set_allowed_origins, revoke_key).'),
        name: z.string().optional().describe('New display name for rename_key.'),
        allowed_origins: z.array(z.string()).optional().describe('Allowed CORS origins array for set_allowed_origins.'),
        grant_id: z.string().optional().describe('MCP OAuth grant id (required for revoke_mcp_grant).'),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'manage_api_keys_and_grants', async (args: any) =>
      run('keys.manage', args, async (a: any) => {
        if (a.action === 'list_keys') {
          const keys = await listApiKeysForProject(auth.organizationId, auth.projectId);
          return textResult({ keys });
        }
        if (a.action === 'list_mcp_grants') {
          const grants = await listMcpOAuthGrantsForProject(auth.organizationId, auth.projectId);
          return textResult({ grants });
        }
        if (a.action === 'revoke_mcp_grant') {
          if (!a.grant_id?.trim()) return errorResult('grant_id is required for action "revoke_mcp_grant".');
          const revoked = await revokeMcpOAuthGrant({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            grantId: a.grant_id.trim(),
            revokedByUserId: actorId(auth),
          });
          return textResult({ revoked_grant_id: revoked.id, revoked_at: revoked.revoked_at ?? null });
        }
        if (!a.api_key_id?.trim()) return errorResult(`api_key_id is required for action "${a.action}".`);
        if (a.action === 'rename_key') {
          if (!a.name?.trim()) return errorResult('name is required for action "rename_key".');
          const key = await renameApiKey({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            apiKeyId: a.api_key_id.trim(),
            name: a.name.trim(),
            actorUserId: actorId(auth),
          });
          return textResult({ api_key: { id: key.id, name: key.name, key_prefix: key.key_prefix } });
        }
        if (a.action === 'set_allowed_origins') {
          if (!Array.isArray(a.allowed_origins)) return errorResult('allowed_origins array is required for action "set_allowed_origins".');
          const key = await setApiKeyAllowedOrigins({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            apiKeyId: a.api_key_id.trim(),
            allowedOrigins: a.allowed_origins,
            actorUserId: actorId(auth),
          });
          return textResult({ api_key: { id: key.id, allowed_origins: key.allowed_origins ?? [] } });
        }
        const key = await revokeApiKey({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          apiKeyId: a.api_key_id.trim(),
          revokedByUserId: actorId(auth),
        });
        return textResult({ revoked_key_id: key.id, revoked_at: key.revoked_at ?? null });
      }),
    ),
  );

  server.registerTool(
    'manage_team_members',
    {
      title: 'List, invite, re-role, suspend, reactivate, or remove org members',
      description: 'Manages organization and project team memberships (cannot remove/demote the last owner). Requires "members.manage" (OAuth human only).',
      inputSchema: toolInputSchema({
        action: z.enum(['list', 'invite', 'update_role', 'suspend', 'reactivate', 'remove']).describe('Membership action to perform.'),
        membership_id: z.string().optional().describe('Membership id (required for update_role, suspend, reactivate, remove).'),
        email: z.string().optional().describe('Invitee email address (required for invite).'),
        role: z.enum(['org_admin', 'viewer', 'project_admin', 'editor', 'operator']).optional().describe('Role for invite (any invite role) or update_role ("org_admin" or "viewer").'),
        project_id: z.string().optional().describe('Target project id when inviting a project-scoped role (defaults to current project).'),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'manage_team_members', async (args: any) =>
      run('members.manage', args, async (a: any) => {
        if (a.action === 'list') {
          const members = await listOrgMembersWithProfiles(auth.organizationId);
          return textResult({ members });
        }
        if (a.action === 'invite') {
          if (!a.email?.trim() || !a.role || !isInviteRole(a.role)) {
            return errorResult('email and valid invite role are required for action "invite".');
          }
          const targetProjectId = a.role === 'project_admin' || a.role === 'editor' || a.role === 'operator'
            ? (a.project_id?.trim() || auth.projectId)
            : undefined;
          const membership = await inviteMemberToOrganization({
            organizationId: auth.organizationId,
            email: a.email.trim(),
            role: a.role,
            invitedByUserId: actorId(auth),
            ...(targetProjectId ? { projectId: targetProjectId } : {}),
          });
          return textResult({ membership });
        }
        if (!a.membership_id?.trim()) return errorResult(`membership_id is required for action "${a.action}".`);
        if (a.action === 'update_role') {
          if (!a.role || !isInvitableRole(a.role)) {
            return errorResult('role must be "org_admin" or "viewer" for action "update_role".');
          }
          const membership = await updateMemberRole(auth.organizationId, a.membership_id.trim(), a.role, actorId(auth));
          return textResult({ membership });
        }
        if (a.action === 'suspend') {
          return textResult({ membership: await suspendOrgMember(auth.organizationId, a.membership_id.trim(), actorId(auth)) });
        }
        if (a.action === 'reactivate') {
          return textResult({ membership: await reactivateOrgMember(auth.organizationId, a.membership_id.trim(), actorId(auth)) });
        }
        await removeOrgMember(auth.organizationId, a.membership_id.trim(), actorId(auth));
        return textResult({ removed_membership_id: a.membership_id.trim() });
      }),
    ),
  );

  server.registerTool(
    'get_cost_guardrail',
    {
      title: 'Get project query cost quota and recent query cost log',
      description: 'Returns the project\'s daily metric-query quota, attribution labels, and recent query cost log entries. Requires "project.manage" (OAuth human only).',
      inputSchema: toolInputSchema({
        log_limit: z.number().int().min(1).max(200).optional().describe('Maximum recent cost log entries to return (default 50).'),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'get_cost_guardrail', async (args: any) =>
      run('project.manage', args, async (a: { log_limit?: number }) => {
        const [quota, entries] = await Promise.all([
          getProjectCostQuota(auth.organizationId, auth.projectId),
          listQueryCostLogEntriesForProject(auth.organizationId, auth.projectId, a.log_limit ?? 50),
        ]);
        return textResult({ quota, recent_entries: entries });
      }),
    ),
  );

  server.registerTool(
    'set_cost_guardrail',
    {
      title: 'Update daily warehouse query quota and cost labels',
      description: 'Sets this project\'s daily query quota cap and BigQuery attribution labels. Requires "project.manage" (OAuth human only).',
      inputSchema: toolInputSchema({
        daily_query_limit: z.number().int().min(1).describe('Maximum metric queries allowed per UTC day for this project.'),
        labels: z.record(z.string()).optional().describe('Key-value cost attribution labels attached to warehouse queries.'),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'set_cost_guardrail', async (args: any) =>
      run('project.manage', args, async (a: { daily_query_limit: number; labels?: Record<string, string> }) => {
        const quota = await setProjectCostQuota({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          dailyQueryLimit: a.daily_query_limit,
          labels: a.labels ?? {},
          setByUserId: actorId(auth),
        });
        return textResult({ quota });
      }),
    ),
  );

  server.registerTool(
    'query_audit_log',
    {
      title: 'Query tamper-evident organization audit log',
      description: 'Lists recent tamper-evident audit log entries for this organization and optionally verifies the cryptographic hash chain. Requires "audit.read" (OAuth human only).',
      inputSchema: toolInputSchema({
        limit: z.number().int().min(1).max(500).optional().describe('Maximum recent entries to return (default 50).'),
        action_filter: z.string().optional().describe('Optional prefix or substring filter on entry.action (e.g. "mcp.", "automation.", "api_key.").'),
        project_only: z.boolean().optional().describe('Set true to filter entries to the current projectId.'),
        verify_chain: z.boolean().optional().describe('Set true to run cryptographic hash-chain integrity verification across the org log.'),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'query_audit_log', async (args: any) =>
      run('audit.read', args, async (a: { limit?: number; action_filter?: string; project_only?: boolean; verify_chain?: boolean }) => {
        const [rawEntries, verification] = await Promise.all([
          listAuditLogEntriesForOrg(auth.organizationId, a.limit ?? 50),
          a.verify_chain === true ? verifyAuditLogChainForOrg(auth.organizationId) : Promise.resolve(null),
        ]);
        const filtered = rawEntries.filter((entry) => {
          if (a.project_only === true && entry.project_id !== auth.projectId) return false;
          if (a.action_filter?.trim() && !entry.action.includes(a.action_filter.trim())) return false;
          return true;
        });
        return textResult({
          count: filtered.length,
          entries: filtered,
          ...(verification ? { chain_verification: verification } : {}),
        });
      }),
    ),
  );

  server.registerTool(
    'manage_tv_pairings',
    {
      title: 'List, claim, configure, or revoke War Room TV pairings',
      description: 'Manages paired wallboard TV displays rotating project boards and live wins (never exposes device tokens or code hashes). Requires "dashboards.write".',
      inputSchema: toolInputSchema({
        action: z.enum(['list', 'claim', 'update', 'revoke']).describe('Operation: list, claim (by pairing code), update settings, or revoke.'),
        pairing_id: z.string().optional().describe('TV pairing id (required for update and revoke).'),
        code: z.string().optional().describe('One-time pairing code displayed on the TV (required for claim).'),
        label: z.string().optional().describe('Display name for the TV wallboard (required for claim and update).'),
        board_ids: z.array(z.string()).optional().describe('Ordered board ids to rotate on this TV (required for claim and update).'),
        rotation_seconds: z.number().int().min(10).max(600).optional().describe('Seconds per board slide (default 30 for claim/update if omitted).'),
        reduced_motion: z.boolean().optional().describe('Disable animated transitions on the TV display (default false).'),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'manage_tv_pairings', async (args: any) =>
      run('dashboards.write', args, async (a: any) => {
        if (a.action === 'list') {
          const pairings = await listTvPairingsForProject(auth.organizationId, auth.projectId);
          return textResult({ pairings: pairings.map(sanitizeTvPairing) });
        }
        if (a.action === 'claim') {
          if (!a.code?.trim() || !a.label?.trim() || !Array.isArray(a.board_ids)) {
            return errorResult('code, label, and board_ids are required for action "claim".');
          }
          const pairing = await claimTvPairing({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            code: a.code.trim(),
            label: a.label.trim(),
            boardIds: a.board_ids,
            rotationSeconds: a.rotation_seconds ?? 30,
            reducedMotion: a.reduced_motion === true,
            claimedByUserId: actorId(auth),
          });
          return textResult({ pairing: sanitizeTvPairing(pairing) });
        }
        if (!a.pairing_id?.trim()) return errorResult(`pairing_id is required for action "${a.action}".`);
        if (a.action === 'revoke') {
          const pairing = await revokeTvPairing({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            pairingId: a.pairing_id.trim(),
            revokedByUserId: actorId(auth),
          });
          return textResult({ pairing: sanitizeTvPairing(pairing) });
        }
        if (!a.label?.trim() || !Array.isArray(a.board_ids)) {
          return errorResult('label and board_ids are required for action "update".');
        }
        const pairing = await updateTvPairingSettings({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          pairingId: a.pairing_id.trim(),
          label: a.label.trim(),
          boardIds: a.board_ids,
          rotationSeconds: a.rotation_seconds ?? 30,
          reducedMotion: a.reduced_motion === true,
          actorUserId: actorId(auth),
        });
        return textResult({ pairing: sanitizeTvPairing(pairing) });
      }),
    ),
  );
}
