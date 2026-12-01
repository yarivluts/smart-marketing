/* eslint-disable @typescript-eslint/no-explicit-any -- matches mcp-tools.ts toolInputSchema callback pattern. */
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  AutomationActionInvalidStateError,
  AutomationActionNotFoundError,
  AutomationKillSwitchEngagedError,
  AutomationTargetNotFoundError,
  deleteCampaignTargetBudget,
  disengageAutomationKillSwitch,
  engageAutomationKillSwitch,
  executeAutomationAction,
  getActiveAutomationGuardrailPolicy,
  getAutomationActionTargetId,
  getAutomationKillSwitchStatus,
  getCampaignPaybackBreakdownForProject,
  getCampaignSpendBreakdownForProject,
  getPaybackOverviewForProject,
  getQualityCalibrationBreakdownForProject,
  GoogleAdsApiError,
  GoogleAdsCredentialConfigError,
  GoogleAdsPluginNotInstalledError,
  importExternalCampaignSnapshots,
  InsufficientWriteTierError,
  InvalidAutomationActionError,
  InvalidCampaignTargetError,
  listAutomationActionsForProject,
  listAutomationActionsForTarget,
  listAutomationTargetStatesForProject,
  listCampaignTargetsForProject,
  MetaAdsApiError,
  MetaAdsCredentialConfigError,
  MetaPluginNotInstalledError,
  OrganizationNotFoundError,
  ProjectNotFoundError,
  proposeAdEditAction,
  proposeCampaignActivationAction,
  proposeCampaignDraftCreateAction,
  proposeKeywordEditAction,
  proposeMetaAdCreativeEditAction,
  proposeMetaAdSetEditAction,
  proposeMetaAdSetTargetingEditAction,
  refreshAutomationTargetState,
  rejectAutomationAction,
  resolveAutomationActionExecutorForTarget,
  rollbackAutomationAction,
  setAutomationGuardrailPolicy,
  setCampaignTargetBudget,
  verifyAutomationAction,
  type AdEditResponsiveSearchAdContent,
  type AutomationActionModel,
  type CampaignDraft,
  type CampaignDraftKeyword,
  type ExternalCampaignSnapshotInput,
  type MetaAdCreativeEditContent,
  type MetaAdSetStatus,
  type MetaAdSetTargetingEdit,
} from '@growthos/firebase-orm-models';
import type { Permission } from '@growthos/shared';
import type { McpAuthContext } from './mcp-auth.guard';
import {
  actorId,
  DESTRUCTIVE_ANNOTATIONS,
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
 * Full Campaign Automation & Campaign Ops MCP surface:
 * - Discover & inspect automation targets and their historical/pending actions
 * - Propose campaign drafts, activations, Google keyword/ad edits, and Meta ad-set/targeting/creative edits
 * - Reject, execute, verify (with guarded-metric auto-rollback), and manually roll back actions
 * - Manage automation guardrail policies and org-wide emergency kill switch
 * - Manage campaign monthly spend budgets and read spend/payback/quality calibration overview
 */

function describeAutomationToolError(error: unknown): string {
  if (
    error instanceof ProjectNotFoundError ||
    error instanceof OrganizationNotFoundError ||
    error instanceof AutomationTargetNotFoundError ||
    error instanceof AutomationActionNotFoundError
  ) {
    return 'Not found.';
  }
  if (
    error instanceof InvalidAutomationActionError ||
    error instanceof AutomationActionInvalidStateError ||
    error instanceof AutomationKillSwitchEngagedError ||
    error instanceof InsufficientWriteTierError ||
    error instanceof GoogleAdsPluginNotInstalledError ||
    error instanceof MetaPluginNotInstalledError
  ) {
    return error.message;
  }
  if (error instanceof GoogleAdsCredentialConfigError || error instanceof MetaAdsCredentialConfigError) {
    return `Ad platform credential is not configured: ${error.reason}`;
  }
  if (error instanceof GoogleAdsApiError || error instanceof MetaAdsApiError) {
    return `Ad platform API call failed: ${error.message}`;
  }
  if (error instanceof InvalidCampaignTargetError) {
    return `Invalid campaign target: ${error.reasons.join('; ')}`;
  }
  throw error;
}

function serializeAction(action: AutomationActionModel) {
  return {
    id: action.id,
    target_id: action.target_id,
    action_type: action.action_type,
    status: action.status,
    before: action.before,
    after: action.after,
    guardrail_violations: action.guardrail_violations ?? [],
    requested_by_user_id: action.requested_by_user_id,
    proposed_at: action.proposed_at,
    approved_by_user_id: action.approved_by_user_id ?? null,
    approved_at: action.approved_at ?? null,
    rejected_by_user_id: action.rejected_by_user_id ?? null,
    rejected_at: action.rejected_at ?? null,
    executed_at: action.executed_at ?? null,
    verified_at: action.verified_at ?? null,
    rolled_back_at: action.rolled_back_at ?? null,
    rollback_reason: action.rollback_reason ?? null,
    failure_reason: action.failure_reason ?? null,
    guarded_metric_regression_pct: action.guarded_metric_regression_pct ?? null,
  };
}

export function registerMcpAutomationTools(server: McpServer, auth: McpAuthContext): void {
  const run = <Args>(permission: Permission, args: unknown, handler: (args: Args) => Promise<ToolResult>) =>
    runPermissionGatedTool(auth, permission, args, handler, describeAutomationToolError);

  server.registerTool(
    'list_automation_targets',
    {
      title: 'List automation targets',
      description:
        'Lists all seeded/imported ad-campaign automation targets in this project with current daily budget, campaign status, linked resource attachment, ad groups/ad sets/ads, and last live read timestamp. Requires "automation.execute" (OAuth human only).',
      inputSchema: toolInputSchema({}),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'list_automation_targets', async (args: any) =>
      run('automation.execute', args, async () => {
        const targets = await listAutomationTargetStatesForProject(auth.organizationId, auth.projectId);
        return textResult({
          targets: targets.map((t) => ({
            id: t.id,
            target_type: t.target_type,
            label: t.label,
            environment_id: t.environment_id,
            daily_budget_usd: t.daily_budget_usd,
            campaign_status: t.campaign_status ?? null,
            campaign_resource_name: t.campaign_resource_name ?? null,
            ad_group_resource_names: t.ad_group_resource_names ?? [],
            ad_resource_names: t.ad_resource_names ?? [],
            meta_ad_set_resource_names: t.meta_ad_set_resource_names ?? [],
            meta_ad_resource_names: t.meta_ad_resource_names ?? [],
            resource_attachment_id: t.resource_attachment_id ?? null,
            last_read_state_at: t.last_read_state_at ?? null,
            updated_at: t.updated_at,
          })),
        });
      }),
    ),
  );

  server.registerTool(
    'sync_automation_targets',
    {
      title: 'Refresh an automation target or import external campaign snapshots',
      description:
        'Synchronizes live ad-platform state into automation targets without mutating external campaigns: action "refresh" re-reads campaign status and budget from the linked Google Ads or Meta Ads executor for target_id; action "import" upserts campaign snapshots from snapshots[]. Requires "automation.execute" (OAuth human only).',
      inputSchema: toolInputSchema({
        action: z.enum(['refresh', 'import']).describe('"refresh" to re-read one target live, or "import" to upsert external campaign snapshots.'),
        target_id: z.string().optional().describe('Required for action "refresh": target id from list_automation_targets.'),
        environment: z.string().optional().describe('Optional environment name or id for action "import" (defaults to prod).'),
        snapshots: z
          .array(z.record(z.unknown()))
          .optional()
          .describe('Required for action "import": array of ExternalCampaignSnapshotInput objects ({ externalCampaignId, platform, name, status, dailyBudgetUsd, ads }).'),
      }),
      annotations: EXTERNAL_WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'sync_automation_targets', async (args: any) =>
      run<{ action: 'refresh' | 'import'; target_id?: string; environment?: string; snapshots?: unknown[] }>('automation.execute', args, async (a) => {
        if (a.action === 'refresh') {
          if (!a.target_id?.trim()) return errorResult('target_id is required for action "refresh".');
          const executor = await resolveAutomationActionExecutorForTarget(
            auth.organizationId,
            auth.projectId,
            a.target_id.trim(),
            resolveKmsBestEffort(),
          );
          const target = await refreshAutomationTargetState({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            targetId: a.target_id.trim(),
            executor,
            refreshedByUserId: actorId(auth),
          });
          return textResult({
            id: target.id,
            campaign_status: target.campaign_status ?? null,
            daily_budget_usd: target.daily_budget_usd,
            last_read_state_at: target.last_read_state_at ?? null,
          });
        }
        if (!Array.isArray(a.snapshots) || a.snapshots.length === 0) {
          return errorResult('snapshots must be a non-empty array for action "import".');
        }
        const env = await resolveTargetEnvironment(auth, a.environment);
        if ('error' in env) return env.error;
        const result = await importExternalCampaignSnapshots({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          environmentId: env.environmentId,
          snapshots: a.snapshots as unknown as ExternalCampaignSnapshotInput[],
          importedByUserId: actorId(auth),
        });
        return textResult({ environment: env.environmentName, created: result.created, updated: result.updated, target_ids: result.targetIds });
      }),
    ),
  );

  server.registerTool(
    'list_automation_actions',
    {
      title: 'List automation actions',
      description:
        'Lists proposed, blocked, awaiting_approval, approved, executed, verified, rejected, failed, or rolled_back automation actions (all or for one target_id). Requires "automation.execute" (OAuth human only).',
      inputSchema: toolInputSchema({
        target_id: z.string().optional().describe('Optional automation target id to filter actions for one campaign.'),
        status: z.string().optional().describe('Optional status filter, e.g. "awaiting_approval", "approved", "executed", "blocked", "verified".'),
        limit: z.number().int().positive().max(200).optional().describe('Maximum actions to return (default 50, max 200).'),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'list_automation_actions', async (args: any) =>
      run<{ target_id?: string; status?: string; limit?: number }>('automation.execute', args, async (a) => {
        const actions = a.target_id?.trim()
          ? await listAutomationActionsForTarget(auth.organizationId, auth.projectId, a.target_id.trim(), a.limit ?? 50)
          : await listAutomationActionsForProject(auth.organizationId, auth.projectId, a.limit ?? 50);
        const filtered = a.status ? actions.filter((act) => act.status === a.status) : actions;
        return textResult({ actions: filtered.map(serializeAction) });
      }),
    ),
  );

  server.registerTool(
    'propose_campaign_change',
    {
      title: 'Propose a campaign, ad, keyword, targeting, or activation change',
      description:
        'Proposes any campaign automation change on target_id, checks all guardrails, and stores a pending action (never executes directly — requires approve_action then execute_action). Supports campaign_draft, campaign_activation, keyword_edit, ad_edit, meta_ad_set_edit, meta_targeting_edit, and meta_creative_edit. Requires "automation.execute" (OAuth human only).',
      inputSchema: toolInputSchema({
        target_id: z.string().min(1).describe('Automation target id from list_automation_targets.'),
        change_type: z
          .enum([
            'campaign_draft',
            'campaign_activation',
            'keyword_edit',
            'ad_edit',
            'meta_ad_set_edit',
            'meta_targeting_edit',
            'meta_creative_edit',
          ])
          .describe('Type of automation change to propose.'),
        draft: z.unknown().optional().describe('Required for campaign_draft: GoogleAdsCampaignDraft or MetaCampaignDraft payload.'),
        ad_group_resource_name: z.string().optional().describe('Required for keyword_edit: Google Ads ad group resource name on this target.'),
        add_keywords: z.array(z.unknown()).optional().describe('For keyword_edit: array of { text, matchType: "EXACT"|"PHRASE"|"BROAD" }.'),
        add_negative_keywords: z.array(z.unknown()).optional().describe('For keyword_edit: negative keywords [{ text, matchType }].'),
        previous_ad_resource_name: z.string().optional().describe('Required for ad_edit: Google Ads RSA resource name on this target.'),
        responsive_search_ad: z.unknown().optional().describe('Required for ad_edit: { headlines, descriptions, finalUrl }.'),
        ad_set_resource_name: z.string().optional().describe('Required for meta_ad_set_edit and meta_targeting_edit: Meta ad set resource name.'),
        daily_budget_usd: z.number().optional().describe('Optional for meta_ad_set_edit: new ad-set daily budget in USD.'),
        status: z.enum(['enabled', 'paused']).optional().describe('Optional for meta_ad_set_edit: "enabled" or "paused".'),
        targeting: z.unknown().optional().describe('Required for meta_targeting_edit: { countries, ageMin, ageMax, genders? }.'),
        ad_resource_name: z.string().optional().describe('Required for meta_creative_edit: Meta ad resource name on this target.'),
        creative: z.unknown().optional().describe('Required for meta_creative_edit: { primaryText, headline, description?, linkUrl }.'),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'propose_campaign_change', async (args: any) =>
      run<any>('automation.execute', args, async (a) => {
        const base = { organizationId: auth.organizationId, projectId: auth.projectId, targetId: a.target_id, requestedByUserId: actorId(auth) };
        let action: AutomationActionModel;
        switch (a.change_type) {
          case 'campaign_draft':
            if (!a.draft || typeof a.draft !== 'object') return errorResult('draft object is required for campaign_draft.');
            action = await proposeCampaignDraftCreateAction({ ...base, draft: a.draft as CampaignDraft });
            break;
          case 'campaign_activation':
            action = await proposeCampaignActivationAction(base);
            break;
          case 'keyword_edit':
            if (!a.ad_group_resource_name?.trim()) return errorResult('ad_group_resource_name is required for keyword_edit.');
            action = await proposeKeywordEditAction({
              ...base,
              adGroupResourceName: a.ad_group_resource_name.trim(),
              addKeywords: (Array.isArray(a.add_keywords) ? a.add_keywords : []) as CampaignDraftKeyword[],
              addNegativeKeywords: (Array.isArray(a.add_negative_keywords) ? a.add_negative_keywords : []) as CampaignDraftKeyword[],
            });
            break;
          case 'ad_edit':
            if (!a.previous_ad_resource_name?.trim() || !a.responsive_search_ad || typeof a.responsive_search_ad !== 'object') {
              return errorResult('previous_ad_resource_name and responsive_search_ad are required for ad_edit.');
            }
            action = await proposeAdEditAction({
              ...base,
              previousAdResourceName: a.previous_ad_resource_name.trim(),
              responsiveSearchAd: a.responsive_search_ad as AdEditResponsiveSearchAdContent,
            });
            break;
          case 'meta_ad_set_edit':
            if (!a.ad_set_resource_name?.trim()) return errorResult('ad_set_resource_name is required for meta_ad_set_edit.');
            action = await proposeMetaAdSetEditAction({
              ...base,
              adSetResourceName: a.ad_set_resource_name.trim(),
              ...(typeof a.daily_budget_usd === 'number' ? { dailyBudgetUsd: a.daily_budget_usd } : {}),
              ...(a.status === 'enabled' || a.status === 'paused' ? { status: a.status as MetaAdSetStatus } : {}),
            });
            break;
          case 'meta_targeting_edit':
            if (!a.ad_set_resource_name?.trim() || !a.targeting || typeof a.targeting !== 'object') {
              return errorResult('ad_set_resource_name and targeting are required for meta_targeting_edit.');
            }
            action = await proposeMetaAdSetTargetingEditAction({
              ...base,
              adSetResourceName: a.ad_set_resource_name.trim(),
              targeting: a.targeting as MetaAdSetTargetingEdit,
            });
            break;
          case 'meta_creative_edit':
            if (!a.ad_resource_name?.trim() || !a.creative || typeof a.creative !== 'object') {
              return errorResult('ad_resource_name and creative are required for meta_creative_edit.');
            }
            action = await proposeMetaAdCreativeEditAction({
              ...base,
              adResourceName: a.ad_resource_name.trim(),
              creative: a.creative as MetaAdCreativeEditContent,
            });
            break;
          default:
            return errorResult(`Unsupported change_type "${String(a.change_type)}".`);
        }
        return textResult({ action: serializeAction(action) });
      }),
    ),
  );

  server.registerTool(
    'reject_action',
    {
      title: 'Reject an awaiting automation action',
      description: 'Rejects an "awaiting_approval" automation action so it can never execute. Requires "automation.approve" (OAuth human only).',
      inputSchema: toolInputSchema({
        action_id: z.string().min(1).describe('The awaiting_approval automation action id.'),
      }),
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'reject_action', async (args: any) =>
      run<{ action_id: string }>('automation.approve', args, async (a) => {
        const action = await rejectAutomationAction({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          actionId: a.action_id,
          rejectedByUserId: actorId(auth),
        });
        return textResult({ action: serializeAction(action) });
      }),
    ),
  );

  server.registerTool(
    'execute_action',
    {
      title: 'Execute an approved automation action',
      description:
        'Executes an "approved" automation action against the target\'s resolved ad-platform executor (Google Ads, Meta Ads, or simulated). Checks kill switch and write tier before acting. Requires "automation.execute" (OAuth human only).',
      inputSchema: toolInputSchema({
        action_id: z.string().min(1).describe('The approved automation action id.'),
      }),
      annotations: EXTERNAL_WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'execute_action', async (args: any) =>
      run<{ action_id: string }>('automation.execute', args, async (a) => {
        const targetId = await getAutomationActionTargetId(auth.organizationId, auth.projectId, a.action_id);
        const executor = await resolveAutomationActionExecutorForTarget(auth.organizationId, auth.projectId, targetId, resolveKmsBestEffort());
        const action = await executeAutomationAction({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          actionId: a.action_id,
          executedByUserId: actorId(auth),
          executor,
        });
        return textResult({ action: serializeAction(action) });
      }),
    ),
  );

  server.registerTool(
    'verify_action',
    {
      title: 'Verify an executed automation action',
      description:
        'Records post-execution verification for an "executed" action; when guarded_metric_before and guarded_metric_after show a regression exceeding maxGuardedMetricRegressionPct, automatically rolls back the campaign change. Requires "automation.execute" (OAuth human only).',
      inputSchema: toolInputSchema({
        action_id: z.string().min(1).describe('The executed automation action id.'),
        guarded_metric_before: z.number().optional().describe('Observed baseline value of the guarded KPI before execution (higher is better).'),
        guarded_metric_after: z.number().optional().describe('Observed post-execution value of the guarded KPI.'),
      }),
      annotations: EXTERNAL_WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'verify_action', async (args: any) =>
      run<{ action_id: string; guarded_metric_before?: number; guarded_metric_after?: number }>('automation.execute', args, async (a) => {
        const targetId = await getAutomationActionTargetId(auth.organizationId, auth.projectId, a.action_id);
        const executor = await resolveAutomationActionExecutorForTarget(auth.organizationId, auth.projectId, targetId, resolveKmsBestEffort());
        const action = await verifyAutomationAction({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          actionId: a.action_id,
          verifiedByUserId: actorId(auth),
          ...(a.guarded_metric_before !== undefined ? { guardedMetricBefore: a.guarded_metric_before } : {}),
          ...(a.guarded_metric_after !== undefined ? { guardedMetricAfter: a.guarded_metric_after } : {}),
          executor,
        });
        return textResult({ action: serializeAction(action) });
      }),
    ),
  );

  server.registerTool(
    'rollback_action',
    {
      title: 'Manually roll back an executed or verified automation action',
      description:
        'Restores the automation target to its pre-action state on the resolved ad platform (budget, activation, keywords, ad copy, or Meta targeting/creative). Requires "automation.execute" (OAuth human only).',
      inputSchema: toolInputSchema({
        action_id: z.string().min(1).describe('The executed or verified automation action id to roll back.'),
      }),
      annotations: EXTERNAL_WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'rollback_action', async (args: any) =>
      run<{ action_id: string }>('automation.execute', args, async (a) => {
        const targetId = await getAutomationActionTargetId(auth.organizationId, auth.projectId, a.action_id);
        const executor = await resolveAutomationActionExecutorForTarget(auth.organizationId, auth.projectId, targetId, resolveKmsBestEffort());
        const action = await rollbackAutomationAction({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          actionId: a.action_id,
          reason: 'manual',
          actorId: actorId(auth),
          executor,
        });
        return textResult({ action: serializeAction(action) });
      }),
    ),
  );

  server.registerTool(
    'get_automation_guardrails',
    {
      title: 'Get project automation guardrail policy',
      description: 'Reads the effective automation guardrail policy (max daily budget change %, spend ceiling, protected targets, allowed UTC hours, max actions/day, max KPI regression %). Requires "automation.execute" (OAuth human only).',
      inputSchema: toolInputSchema({}),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'get_automation_guardrails', async (args: any) =>
      run('automation.execute', args, async () => textResult(await getActiveAutomationGuardrailPolicy(auth.organizationId, auth.projectId))),
    ),
  );

  server.registerTool(
    'update_automation_guardrails',
    {
      title: 'Update project automation guardrail policy',
      description:
        'Sets the project\'s automation guardrail limits. Omitted fields keep their current active value; pass null for a numeric ceiling/hour bound to clear it. Requires "automation.execute" (OAuth human only).',
      inputSchema: toolInputSchema({
        max_daily_budget_change_pct: z.number().nullable().optional().describe('Max percentage budget change per action (or null for unlimited).'),
        spend_ceiling_usd: z.number().nullable().optional().describe('Absolute daily budget ceiling in USD (or null).'),
        protected_target_ids: z.array(z.string()).optional().describe('Target ids locked against automated changes.'),
        allowed_hours_start_utc: z.number().int().nullable().optional().describe('Start of allowed UTC execution window 0..23 (must pair with allowed_hours_end_utc or both null).'),
        allowed_hours_end_utc: z.number().int().nullable().optional().describe('End of allowed UTC execution window 0..23.'),
        max_actions_per_day: z.number().int().nullable().optional().describe('Maximum proposed/executed actions per day (or null).'),
        max_guarded_metric_regression_pct: z.number().nullable().optional().describe('Regression % threshold that triggers auto-rollback on verify_action.'),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'update_automation_guardrails', async (args: any) =>
      run<any>('automation.execute', args, async (a) => {
        const current = await getActiveAutomationGuardrailPolicy(auth.organizationId, auth.projectId);
        const startHour = a.allowed_hours_start_utc !== undefined ? a.allowed_hours_start_utc : (current.allowedHours?.startHourUtc ?? null);
        const endHour = a.allowed_hours_end_utc !== undefined ? a.allowed_hours_end_utc : (current.allowedHours?.endHourUtc ?? null);
        if ((startHour === null) !== (endHour === null)) {
          return errorResult('allowed_hours_start_utc and allowed_hours_end_utc must both be set or both be null.');
        }
        const saved = await setAutomationGuardrailPolicy({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          maxDailyBudgetChangePct: a.max_daily_budget_change_pct !== undefined ? a.max_daily_budget_change_pct : current.maxDailyBudgetChangePct,
          spendCeilingUsd: a.spend_ceiling_usd !== undefined ? a.spend_ceiling_usd : current.spendCeilingUsd,
          protectedTargetIds: Array.isArray(a.protected_target_ids) ? a.protected_target_ids : current.protectedTargetIds,
          allowedHours: startHour !== null && endHour !== null ? { startHourUtc: startHour, endHourUtc: endHour } : null,
          maxActionsPerDay: a.max_actions_per_day !== undefined ? a.max_actions_per_day : current.maxActionsPerDay,
          maxGuardedMetricRegressionPct:
            a.max_guarded_metric_regression_pct !== undefined ? a.max_guarded_metric_regression_pct : current.maxGuardedMetricRegressionPct,
          setByUserId: actorId(auth),
        });
        return textResult({ id: saved.id, set_at: saved.set_at });
      }),
    ),
  );

  server.registerTool(
    'get_automation_kill_switch',
    {
      title: 'Get org automation emergency kill switch state',
      description: 'Reads whether the organization-wide emergency automation kill switch is currently engaged (pausing all proposals, approvals, and executions). Requires "automation.execute" (OAuth human only).',
      inputSchema: toolInputSchema({}),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'get_automation_kill_switch', async (args: any) =>
      run('automation.execute', args, async () => textResult(await getAutomationKillSwitchStatus(auth.organizationId))),
    ),
  );

  server.registerTool(
    'set_automation_kill_switch',
    {
      title: 'Engage or disengage org automation emergency kill switch',
      description: 'Engages (engaged: true with required reason) or disengages (engaged: false) the organization-wide automation emergency stop. Requires "automation.execute" (OAuth human only).',
      inputSchema: toolInputSchema({
        engaged: z.boolean().describe('true to pause all automation org-wide immediately; false to resume.'),
        reason: z.string().optional().describe('Required non-empty reason when engaged is true.'),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'set_automation_kill_switch', async (args: any) =>
      run<{ engaged: boolean; reason?: string }>('automation.execute', args, async (a) => {
        if (a.engaged) {
          const reason = a.reason?.trim();
          if (!reason) return errorResult('reason is required when engaging the kill switch.');
          return textResult(await engageAutomationKillSwitch({ organizationId: auth.organizationId, reason, actorId: actorId(auth) }));
        }
        return textResult(await disengageAutomationKillSwitch({ organizationId: auth.organizationId, actorId: actorId(auth) }));
      }),
    ),
  );

  server.registerTool(
    'get_campaign_ops_overview',
    {
      title: 'Get campaign spend targets, payback windows and quality calibration',
      description:
        'Returns monthly campaign budget targets plus (when the warehouse is connected) trailing campaign spend vs budget, 7/14/30/40-day payback overview, per-campaign 40d ROI, and signup quality calibration tiers. Read-only (`mcp.read`).',
      inputSchema: toolInputSchema({
        environment: z.string().optional().describe('Optional environment name or id (OAuth only; API keys always inspect their bound environment).'),
        include_warehouse: z.boolean().optional().describe('When true (default), also query spend, payback and quality calibration from the warehouse.'),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'get_campaign_ops_overview', async (args: any) => {
      const a = (args ?? {}) as { environment?: string; include_warehouse?: boolean };
      const env = await resolveTargetEnvironment(auth, a.environment);
      if ('error' in env) return env.error;
      const targets = await listCampaignTargetsForProject(auth.organizationId, auth.projectId);
      const serializedTargets = targets.map((t) => ({
        campaign_id: t.campaign_id,
        monthly_budget: t.monthly_budget,
        updated_at: t.updated_at,
      }));
      if (a.include_warehouse === false) {
        return textResult({ environment: env.environmentName, targets: serializedTargets });
      }
      const opts = { environmentId: env.environmentId };
      const [spend, payback, campaignPayback, quality] = await Promise.all([
        getCampaignSpendBreakdownForProject(auth.organizationId, auth.projectId, opts),
        getPaybackOverviewForProject(auth.organizationId, auth.projectId, opts),
        getCampaignPaybackBreakdownForProject(auth.organizationId, auth.projectId, opts),
        getQualityCalibrationBreakdownForProject(auth.organizationId, auth.projectId, opts),
      ]);
      return textResult({
        environment: env.environmentName,
        targets: serializedTargets,
        spend_breakdown: spend,
        payback_overview: payback,
        campaign_payback: campaignPayback,
        quality_calibration: quality,
      });
    }),
  );

  server.registerTool(
    'set_campaign_target',
    {
      title: 'Set or delete a campaign monthly spend budget target',
      description: 'Sets (or deletes when delete: true) the monthly budget target for a campaign_id used in Campaign Ops spend tracking. Requires "dashboards.write".',
      inputSchema: toolInputSchema({
        campaign_id: z.string().min(1).describe('Campaign identifier (from ad_spend records or ad platform).'),
        monthly_budget: z.number().optional().describe('Positive monthly spend budget target (required unless delete is true).'),
        delete: z.boolean().optional().describe('Set true to remove the budget target for campaign_id.'),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'set_campaign_target', async (args: any) =>
      run<{ campaign_id: string; monthly_budget?: number; delete?: boolean }>('dashboards.write', args, async (a) => {
        if (a.delete === true) {
          await deleteCampaignTargetBudget(auth.organizationId, auth.projectId, a.campaign_id);
          return textResult({ campaign_id: a.campaign_id, deleted: true });
        }
        if (typeof a.monthly_budget !== 'number' || !Number.isFinite(a.monthly_budget)) {
          return errorResult('monthly_budget is required unless delete is true.');
        }
        const saved = await setCampaignTargetBudget({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          campaignId: a.campaign_id,
          monthlyBudget: a.monthly_budget,
          updatedByUserId: actorId(auth),
        });
        return textResult({ campaign_id: saved.campaign_id, monthly_budget: saved.monthly_budget, updated_at: saved.updated_at });
      }),
    ),
  );
}
