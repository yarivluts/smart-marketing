/**
 * @growthos/firebase-orm-models - the ONLY sanctioned way to touch Firestore.
 * Every model extends @arbel/firebase-orm's BaseModel; app code must never use
 * the raw Firebase SDK (see CLAUDE.md).
 *
 * The identity / RBAC hierarchy (plan 08 par.1.1). Role/permission vocabulary
 * lives in `@growthos/shared` (policy engine, KAN-23) and is re-exported here
 * for convenience since every model in this package is typed against it.
 */
import 'reflect-metadata';

export {
  ROLES,
  isRole,
  SCOPE_LEVELS,
  isScopeLevel,
  PRINCIPAL_TYPES,
  ENVIRONMENTS,
  API_KEY_SCOPES,
  isApiKeyScope,
  API_KEY_PREFIXES,
  apiKeyMode,
  apiKeyModeForEnvironment,
  PLUGIN_TYPES,
  isPluginType,
  PLUGIN_SCOPES,
  isPluginScope,
  PLUGIN_CONFIG_FIELD_TYPES,
  isPluginConfigFieldType,
  PluginManifestValidationError,
  MAPPING_RECORD_KINDS,
  isMappingRecordKind,
  MAPPING_RULE_TRANSFORMS,
  isMappingRuleTransform,
  MAPPING_CAST_TYPES,
  isMappingCastType,
} from '@growthos/shared';
export type {
  Role,
  ScopeLevel,
  PrincipalType,
  Environment,
  ApiKeyScope,
  ApiKeyMode,
  PluginType,
  PluginScope,
  PluginConfigFieldType,
  PluginConfigFieldSchema,
  PluginManifest,
  PluginManifestRegisters,
  PluginManifestEndpoints,
  MappingRecordKind,
  MappingRuleTransform,
  MappingCastType,
  MappingRule,
  MappingRuleInput,
  MappingApplyResult,
  MappingSuggestion,
  SegmentSuggestion,
  WinRuleFilter,
  WinRuleFilterOperator,
  GuardrailViolation,
  GuardrailViolationType,
} from '@growthos/shared';
export * from './models/user.model';
export * from './models/organization.model';
export * from './models/membership.model';
export * from './models/project.model';
export * from './models/environment.model';
export * from './models/role-binding.model';
export * from './models/service-account.model';
export * from './models/shared-credential.model';
export * from './models/meta-oauth-session.model';
export * from './models/resource-template.model';
export * from './models/org-person.model';
export * from './models/resource-attachment.model';
export * from './models/api-key.model';
export * from './models/schema-def.model';
export * from './models/metric-def.model';
export * from './models/ingest-batch.model';
export * from './models/backfill.model';
export * from './models/ad-studio.model';
export * from './models/ad-studio-export.model';
export * from './models/ad-studio-image.model';
export * from './models/ad-studio-reference.model';
export * from './models/ad-studio-run.model';
export * from './models/growth-pilot.model';
export * from './models/growth-pilot-settings.model';
export * from './models/push-notification.model';
export * from './models/ad-studio-brand-kit.model';
export * from './models/ad-studio-demo.model';
export * from './models/ad-studio-gallery.model';
export * from './models/ad-share-link.model';
export * from './models/ad-share-feedback.model';
export * from './models/ad-share-audio-suggestion.model';
export * from './models/ingest-dedup-key.model';
export * from './models/pipeline-message.model';
export * from './models/raw-record.model';
export * from './models/quarantined-record.model';
export * from './models/audit-log-entry.model';
export * from './models/orchestration-run.model';
export * from './models/project-cost-quota.model';
export * from './models/query-cost-log-entry.model';
export * from './models/tracking-alert.model';
export * from './models/quality-mix-alert.model';
export * from './models/plugin-manifest.model';
export * from './models/plugin-install.model';
export * from './models/plugin-source-run.model';
export * from './models/plugin-sink-run.model';
export * from './models/meta-lookalike-audience.model';
export * from './models/board.model';
export * from './models/goal.model';
export * from './models/campaign-target.model';
export * from './models/firmographic-composition-alert.model';
export * from './models/hook-endpoint.model';
export * from './models/hook-delivery.model';
export * from './models/field-mapping.model';
export * from './models/win-rule.model';
export * from './models/win-event.model';
export * from './models/tv-pairing.model';
export * from './models/onboarding-state.model';
export * from './models/automation-guardrail-policy.model';
export * from './models/automation-kill-switch-event.model';
export * from './models/automation-target-state.model';
export * from './models/automation-action.model';
export * from './models/mcp-oauth-client.model';
export * from './models/mcp-oauth-grant.model';
export * from './models/segment.model';
export * from './models/rep-collection-entry.model';
export * from './firestore-connection';
export * from './services/membership.service';
export * from './services/user.service';
export * from './services/organization.service';
export * from './services/project-settings.service';
export * from './services/invite.service';
export * from './services/resource-library.service';
export * from './services/key.service';
export * from './services/vault.service';
export * from './services/meta-oauth.service';
export * from './services/ad-platform-connection.service';
export * from './services/schema-registry.service';
export * from './services/backfill.service';
export * from './services/ad-studio.service';
export * from './services/ad-studio-export.service';
export * from './services/ad-studio-video.service';
export * from './services/ad-studio-planning.service';
export * from './services/ad-studio-audience.service';
export * from './services/ad-studio-brand-kit.service';
export * from './services/ad-studio-demo.service';
export * from './services/ad-studio-gallery.service';
export * from './services/ad-share-link.service';
export * from './services/ad-share-feedback.service';
export * from './services/ad-share-audio-suggestion.service';
export * from './services/ad-studio-image.service';
export * from './services/ad-studio-reference.service';
export * from './services/ad-studio-run.service';
export * from './services/growth-pilot.service';
export * from './services/growth-pilot-settings.service';
export * from './services/activity-events.service';
export * from './services/push-notification.service';
export * from './services/ad-studio-publish.service';
export * from './services/landing-page-results.service';
export * from './services/metric-registry.service';
export * from './services/metric-unit-backfill.service';
export * from './services/metrics-compiler.service';
export * from './services/metrics-query.service';
export * from './services/ingest.service';
export * from './services/pipeline.service';
export * from './services/quarantine.service';
export * from './services/audit-log.service';
export * from './services/orchestration.service';
export * from './services/cost-guardrail.service';
export * from './services/tracking-alert.service';
export * from './services/feedback.service';
export * from './services/plugin-registry.service';
export * from './services/plugin-runtime.service';
export * from './services/stripe-plugin.service';
export * from './services/billing-recovery.service';
export * from './services/ga4-plugin.service';
export * from './services/source-plugin-dispatch.service';
export * from './services/crm-sync.service';
export * from './services/metric-pack-dispatch.service';
export * from './services/board.service';
export * from './services/goal.service';
export * from './services/campaign-target.service';
export * from './services/touchpoint-capture.service';
export * from './services/hook-signature';
export * from './services/hook.service';
export * from './services/field-mapping.service';
export * from './services/win-rule.service';
export * from './services/trial-pipeline.service';
export * from './services/tv-pairing.service';
export * from './services/onboarding.service';
export * from './services/product-analytics.service';
export * from './pipeline';
export * from './services/ingest-health.service';
export * from './services/setup-health.service';
export * from './services/installation-verification.service';
export * from './vault';
export * from './rate-limit';
export * from './warehouse';
export * from './orchestration';
export * from './plugin-runtime';
export * from './plugin-runtime/landing-page-pack';
export * from './plugin-runtime/feedback-pack';
export * from './plugin-runtime/churn-reason-pack';
export * from './plugin-runtime/campaign-ops-pack';
export * from './plugin-runtime/firmographic-pack';
export * from './plugin-runtime/experiment-pack';
export * from './services/churn-reason.service';
export * from './services/experiment.service';
export * from './plugin-runtime/support-pack';
export * from './services/support.service';
export * from './plugin-runtime/sales-pack';
export * from './services/sales.service';
export * from './plugin-runtime/quality-score-pack';
export * from './services/quality-score.service';
export * from './services/firmographic.service';
export * from './services/automation-guardrail.service';
export * from './services/automation-kill-switch.service';
export * from './services/automation.service';
export * from './automation-runtime';
export * from './services/google-ads-plugin.service';
export * from './services/meta-ads-plugin.service';
export * from './services/automation-executor-resolver.service';
export * from './services/mcp-oauth.service';
export * from './services/mcp-tools.service';
export * from './services/warehouse-freshness.service';
export * from './services/customer-coverage.service';
export * from './services/schema-mart.service';
export * from './warehouse/schema-mart';
export * from './warehouse/core-table-catalog';
export * from './services/segment.service';
export * from './services/rep-collection.service';
export * from './plugin-runtime/easysign';

