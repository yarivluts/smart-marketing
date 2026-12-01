/* eslint-disable @typescript-eslint/no-explicit-any -- matches mcp-tools.ts toolInputSchema callback pattern. */
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  activeSchemaNamesForKind,
  auditMetricCatalogHealth,
  evaluateProjectSetupHealth,
  getAdStudioBrandKit,
  getAutomationKillSwitchStatus,
  getConfirmedFunnelSteps,
  getCustomerEntityCoverage,
  getPaybackOverviewForProject,
  getWarehouseFreshnessForProject,
  listActiveTrackingAlertsForProject,
  listAdShareFeedbackForProject,
  listAdShareProposals,
  listAdStudioBriefs,
  listAutomationActionsForProject,
  listAutomationTargetStatesForProject,
  listBoardsForProject,
  listEnvironmentsForProject,
  listFailedPipelineMessagesForProject,
  listGoalsForProject,
  listHookDeliveriesForProject,
  listMetricDefinitionsForProject,
  listOrchestrationRunsForProject,
  listOrgProjects,
  listPendingAttachmentsForOrg,
  listPluginInstallsForProject,
  listProjectInsights,
  listQuarantinedRecordsForProject,
  listQueuedPipelineMessagesForProject,
  listRecentBillingEventsForProject,
  listRecentWinEventsForProject,
  listSchemaDefinitionsForProject,
  listSegmentsForProject,
  listWinRulesForProject,
  ProjectQueryQuotaExceededError,
  queryGoalProgress,
  resolveMetricDisplayUnits,
  searchProjectCustomers,
  verifyInstallationForEnvironment,
  WarehouseNotConfiguredError,
  type SchemaDefModel,
} from '@growthos/firebase-orm-models';
import type { Permission } from '@growthos/shared';
import type { McpAuthContext } from './mcp-auth.guard';
import { loadGrowthPilotSnapshot } from './mcp-growth-pilot-tools';
import {
  actorId,
  projectWebUrl,
  READ_ONLY_ANNOTATIONS,
  resolveCallerPermissions,
  resolveTargetEnvironment,
  webAppBaseUrl,
} from './mcp-helpers';
import { auditedToolHandler, errorResult, textResult, toolInputSchema } from './mcp-tools';

/**
 * Composite MCP-native power tools designed specifically for AI agents:
 * - `whoami` — discover identity, effective permissions, environment binding, and unlocked capabilities in 1 call
 * - `get_project_overview` — complete workspace state in 1 round trip, permission-filtered and warehouse-safe
 * - `get_pending_approvals` — unified human-in-the-loop inbox across automation, Growth Pilot, Ad Studio feedback, resource approvals, and ingest triage
 * - `search_workspace` — single cross-entity search across schemas, metrics, boards, goals, segments, win rules, plugins, briefs, and campaign targets
 * - `get_customer_360` — unified Customer 360 lookup enforcing `pii.read` field redaction
 * - `diagnose_tracking_end_to_end` — full pipeline + tracking diagnostic with prioritized MCP fix recommendations
 * - `get_executive_digest` — ready-to-present executive briefing combining KPIs, goals, wins, insights, campaign payback, and pending decisions
 */

const PII_REDACTION_PLACEHOLDER = '[redacted — requires "pii.read"]';

function redactPropertiesBySchemas(
  properties: unknown,
  piiFieldNames: ReadonlySet<string>,
  hasPiiRead: boolean,
): { data: unknown; redactedFields: string[] } {
  if (hasPiiRead || typeof properties !== 'object' || properties === null || Array.isArray(properties)) {
    return { data: properties, redactedFields: [] };
  }
  const redactedFields: string[] = [];
  const cloned: Record<string, unknown> = { ...(properties as Record<string, unknown>) };
  for (const fieldName of Object.keys(cloned)) {
    if (piiFieldNames.has(fieldName)) {
      cloned[fieldName] = PII_REDACTION_PLACEHOLDER;
      redactedFields.push(fieldName);
    }
  }
  return { data: cloned, redactedFields };
}

function collectPiiFieldNames(schemas: readonly SchemaDefModel[], targetSchemaName?: string): Set<string> {
  const names = new Set<string>(['email', 'phone', 'phone_number', 'full_name', 'first_name', 'last_name', 'address', 'ip', 'ip_address']);
  for (const def of schemas) {
    if (def.status !== 'active' || def.kind !== 'entity') continue;
    if (targetSchemaName && def.name !== targetSchemaName) continue;
    for (const field of def.field_defs ?? []) {
      if (field.is_pii) {
        names.add(field.name);
      }
    }
  }
  return names;
}

function buildCapabilitySummary(perms: ReadonlySet<Permission>) {
  return {
    workspace_and_discovery: perms.has('mcp.read'),
    metrics_and_analytics_read: perms.has('mcp.read') || perms.has('dashboards.read'),
    boards_goals_segments_winrules_write: perms.has('dashboards.write'),
    schemas_write: perms.has('schema.write'),
    metrics_write: perms.has('metrics.write'),
    ingest_and_pipeline: perms.has('ingest.write'),
    ad_studio_and_growth_pilot: perms.has('ai.use'),
    campaign_automation_propose_execute: perms.has('automation.execute'),
    campaign_automation_approve: perms.has('automation.approve'),
    plugins: perms.has('plugin.install'),
    project_configure: perms.has('project.configure'),
    project_manage: perms.has('project.manage'),
    resources_manage: perms.has('resources.manage'),
    keys_manage: perms.has('keys.manage'),
    members_manage: perms.has('members.manage'),
    audit_read: perms.has('audit.read'),
    pii_read: perms.has('pii.read'),
    data_export: perms.has('data.export'),
  };
}

export function registerMcpWorkspaceTools(server: McpServer, auth: McpAuthContext): void {
  server.registerTool(
    'whoami',
    {
      title: 'Inspect caller identity, permissions, and unlocked capabilities',
      description:
        'Returns the authenticated principal (OAuth user or API key), organization/project/environment scope, live effective permissions, unlocked feature categories, and web app deep links.',
      inputSchema: toolInputSchema({}),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'whoami', async () => {
      const [perms, projects, environments] = await Promise.all([
        resolveCallerPermissions(auth),
        listOrgProjects(auth.organizationId, { includeArchived: true }),
        listEnvironmentsForProject(auth.organizationId, auth.projectId),
      ]);
      const project = projects.find((p) => p.id === auth.projectId);
      const boundEnv = auth.environmentId ? environments.find((e) => e.id === auth.environmentId) : null;
      return textResult({
        principal_kind: auth.principalKind,
        actor_id: actorId(auth),
        organization_id: auth.organizationId,
        project: project
          ? { id: project.id, name: project.name, vertical: project.vertical ?? null, currency: project.currency ?? 'USD', timezone: project.timezone ?? 'UTC' }
          : { id: auth.projectId },
        environment_scope: boundEnv ? { mode: 'bound', environment: { id: boundEnv.id, name: boundEnv.name } } : { mode: 'project_wide', environments: environments.map((e) => ({ id: e.id, name: e.name })) },
        permissions: [...perms].sort(),
        capabilities: buildCapabilitySummary(perms),
        web_urls: {
          base: webAppBaseUrl(),
          project_home: projectWebUrl(auth, ''),
          ad_studio: projectWebUrl(auth, '/ad-studio'),
          growth_pilot: projectWebUrl(auth, '/growth-pilot'),
          automation: projectWebUrl(auth, '/automation'),
          developers_mcp: webAppBaseUrl() ? `${webAppBaseUrl()}/en/developers/mcp` : null,
        },
      });
    }),
  );

  server.registerTool(
    'get_project_overview',
    {
      title: 'Get comprehensive project workspace overview',
      description:
        'Fetches a full snapshot of the project in one call: project metadata, environments, funnel, schema/metric/board/goal/segment/win-rule counts, setup health, tracking alerts, and (where permitted) Ad Studio briefs, Growth Pilot, Campaign Automation, and pipeline health.',
      inputSchema: toolInputSchema({
        include_goal_progress: z
          .boolean()
          .optional()
          .describe('When true (default), attempts to query live pace for active goals (degrades gracefully when warehouse is unconfigured).'),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'get_project_overview', async (args: any) => {
      const a = args as { include_goal_progress?: boolean };
      const [
        perms,
        projects,
        environments,
        funnelSteps,
        schemas,
        metrics,
        metricProblems,
        boards,
        goals,
        segments,
        winRules,
        alerts,
        setupHealth,
      ] = await Promise.all([
        resolveCallerPermissions(auth),
        listOrgProjects(auth.organizationId, { includeArchived: true }),
        listEnvironmentsForProject(auth.organizationId, auth.projectId),
        getConfirmedFunnelSteps(auth.organizationId, auth.projectId),
        listSchemaDefinitionsForProject(auth.organizationId, auth.projectId),
        listMetricDefinitionsForProject(auth.organizationId, auth.projectId),
        auditMetricCatalogHealth(auth.organizationId, auth.projectId),
        listBoardsForProject(auth.organizationId, auth.projectId),
        listGoalsForProject(auth.organizationId, auth.projectId),
        listSegmentsForProject(auth.organizationId, auth.projectId),
        listWinRulesForProject(auth.organizationId, auth.projectId),
        listActiveTrackingAlertsForProject(auth.organizationId, auth.projectId),
        evaluateProjectSetupHealth({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          ...(auth.environmentId ? { environmentId: auth.environmentId } : {}),
        }),
      ]);

      const project = projects.find((p) => p.id === auth.projectId);
      const activeSchemas = schemas.filter((s) => s.status === 'active');
      const activeMetrics = metrics.filter((m) => m.status === 'active');

      const goalSummaries = await Promise.all(
        goals.slice(0, 10).map(async (goal) => {
          let progress: Record<string, unknown> | null = null;
          if (a.include_goal_progress !== false && goal.status === 'active') {
            try {
              const outcome = await queryGoalProgress({ organizationId: auth.organizationId, projectId: auth.projectId, goal });
              progress = outcome.ok
                ? {
                    available: true,
                    pace: outcome.progress.status,
                    actual: outcome.actualValue,
                    projected: outcome.progress.projectedFinalValue,
                  }
                : { available: false, reason: outcome.reason };
            } catch (err) {
              if (err instanceof WarehouseNotConfiguredError || err instanceof ProjectQueryQuotaExceededError) {
                progress = { available: false, reason: err instanceof WarehouseNotConfiguredError ? 'warehouse_not_configured' : 'quota_exceeded' };
              }
            }
          }
          return {
            id: goal.id,
            name: goal.name,
            metric_name: goal.metric_name,
            status: goal.status,
            target_value: goal.target_value,
            start_date: goal.start_date,
            deadline: goal.deadline,
            ...(progress ? { progress } : {}),
          };
        }),
      );

      let adStudio: Record<string, unknown> | null = null;
      let growthPilot: Record<string, unknown> | null = null;
      if (perms.has('ai.use')) {
        const [briefs, brandKit, pilotSnap] = await Promise.all([
          listAdStudioBriefs(auth.organizationId, auth.projectId),
          getAdStudioBrandKit(auth.organizationId, auth.projectId),
          loadGrowthPilotSnapshot(auth.organizationId, auth.projectId, 10),
        ]);
        adStudio = {
          briefs_count: briefs.length,
          brand_kit_configured: Boolean(brandKit.brandName),
          briefs: briefs.slice(0, 10).map((b) => ({ id: b.id, name: b.name, objective: b.objective, language: b.language })),
        };
        growthPilot = pilotSnap.pilot
          ? {
              status: pilotSnap.pilot.status,
              paused: pilotSnap.pilot.status === 'paused',
              site_url: pilotSnap.pilot.site_url,
              targets_count: pilotSnap.targets.length,
              pending_proposals_count: pilotSnap.proposals.filter((p) => p.status === 'pending').length,
            }
          : { status: 'not_started' };
      }

      let automation: Record<string, unknown> | null = null;
      if (perms.has('automation.execute') || perms.has('automation.approve')) {
        const [targets, actions, killSwitch] = await Promise.all([
          listAutomationTargetStatesForProject(auth.organizationId, auth.projectId),
          listAutomationActionsForProject(auth.organizationId, auth.projectId),
          getAutomationKillSwitchStatus(auth.organizationId),
        ]);
        automation = {
          kill_switch_engaged: killSwitch.engaged,
          targets_count: targets.length,
          awaiting_approval_count: actions.filter((act) => act.status === 'awaiting_approval').length,
        };
      }

      let pipeline: Record<string, unknown> | null = null;
      if (perms.has('ingest.write')) {
        const [quarantined, queued, failed, freshness] = await Promise.all([
          listQuarantinedRecordsForProject(auth.organizationId, auth.projectId, 50, auth.environmentId),
          listQueuedPipelineMessagesForProject(auth.organizationId, auth.projectId, 50, auth.environmentId),
          listFailedPipelineMessagesForProject(auth.organizationId, auth.projectId, 50, auth.environmentId),
          getWarehouseFreshnessForProject({ organizationId: auth.organizationId, projectId: auth.projectId }),
        ]);
        pipeline = {
          open_quarantined_count: quarantined.filter((r) => r.status === 'quarantined').length,
          queued_messages_count: queued.length,
          failed_messages_count: failed.length,
          warehouse_freshness: freshness,
        };
      }

      return textResult({
        project: project
          ? { id: project.id, name: project.name, vertical: project.vertical ?? null, currency: project.currency ?? 'USD', timezone: project.timezone ?? 'UTC', archived_at: project.archived_at ?? null }
          : { id: auth.projectId },
        environments: environments.map((e) => ({ id: e.id, name: e.name })),
        funnel_steps: funnelSteps,
        counts: {
          active_schemas: activeSchemas.length,
          schemas_by_kind: {
            event: activeSchemas.filter((s) => s.kind === 'event').length,
            entity: activeSchemas.filter((s) => s.kind === 'entity').length,
            measure: activeSchemas.filter((s) => s.kind === 'measure').length,
          },
          active_metrics: activeMetrics.length,
          broken_metrics: metricProblems.length,
          boards: boards.length,
          goals: goals.length,
          segments: segments.length,
          win_rules: winRules.length,
          active_tracking_alerts: alerts.length,
        },
        setup_health: setupHealth.environments.map((env) => ({
          environment_id: env.environmentId,
          environment_name: env.environmentName,
          score: env.score,
          connected_count: env.connectedCount,
          total_count: env.totalCount,
        })),
        goals: goalSummaries,
        ...(adStudio ? { ad_studio: adStudio } : {}),
        ...(growthPilot ? { growth_pilot: growthPilot } : {}),
        ...(automation ? { automation } : {}),
        ...(pipeline ? { pipeline } : {}),
      });
    }),
  );

  server.registerTool(
    'get_pending_approvals',
    {
      title: 'Get unified pending approval and triage inbox',
      description:
        'Aggregates every item awaiting human or admin review across all permitted domains: campaign automation actions, Growth Pilot proposals, Ad Studio client feedback & AI proposals, org resource attachment requests, and ingest/hook triage queues.',
      inputSchema: toolInputSchema({}),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'get_pending_approvals', async () => {
      const perms = await resolveCallerPermissions(auth);

      const result: Record<string, unknown> = {
        checked_permissions: [...perms].sort(),
      };
      let totalPending = 0;

      if (perms.has('automation.approve') || perms.has('automation.execute')) {
        const actions = await listAutomationActionsForProject(auth.organizationId, auth.projectId);
        const awaiting = actions.filter((a) => a.status === 'awaiting_approval');
        totalPending += awaiting.length;
        result.automation_actions = {
          count: awaiting.length,
          items: awaiting.map((a) => ({
            id: a.id,
            target_id: a.target_id,
            action_type: a.action_type,
            proposed_at: a.proposed_at,
            before: a.before,
            after: a.after,
          })),
          next_tool: 'approve_action or reject_action',
        };
      }

      if (perms.has('ai.use')) {
        const [pilotSnap, feedback, proposals] = await Promise.all([
          loadGrowthPilotSnapshot(auth.organizationId, auth.projectId, 10),
          listAdShareFeedbackForProject(auth.organizationId, auth.projectId),
          listAdShareProposals(auth.organizationId, auth.projectId),
        ]);
        const pendingPilot = (pilotSnap.proposals ?? []).filter((p) => p.status === 'pending');
        const openFeedback = feedback.filter((f) => f.status === 'open');
        const pendingProposals = proposals.filter((p) => p.status === 'pending');
        totalPending += pendingPilot.length + openFeedback.length + pendingProposals.length;
        result.growth_pilot_proposals = {
          count: pendingPilot.length,
          items: pendingPilot.map((p) => ({ id: p.id, target_id: p.target_id, kind: p.kind, status: p.status, created_on: p.created_on })),
          next_tool: 'decide_growth_pilot_proposal',
        };
        result.ad_studio_client_feedback = {
          open_feedback_count: openFeedback.length,
          pending_ai_proposals_count: pendingProposals.length,
          next_tool: 'manage_ad_client_feedback',
        };
      }

      if (perms.has('resources.manage')) {
        const pendingAttachments = await listPendingAttachmentsForOrg(auth.organizationId);
        const projectPending = pendingAttachments.filter((att) => att.project_id === auth.projectId);
        totalPending += projectPending.length;
        result.resource_attachments = {
          project_pending_count: projectPending.length,
          org_pending_count: pendingAttachments.length,
          items: pendingAttachments.map((att) => ({
            id: att.id,
            project_id: att.project_id,
            resource_kind: att.resource_kind,
            resource_id: att.resource_id,
            requested_at: att.requested_at,
          })),
          next_tool: 'manage_org_resource_library (decide_attachment)',
        };
      }

      if (perms.has('ingest.write')) {
        const [deliveries, quarantined] = await Promise.all([
          listHookDeliveriesForProject(auth.organizationId, auth.projectId),
          listQuarantinedRecordsForProject(auth.organizationId, auth.projectId, 100, auth.environmentId),
        ]);
        const pendingDeliveries = deliveries.filter((d) => d.status === 'pending');
        const openQuarantined = quarantined.filter((q) => q.status === 'quarantined');
        totalPending += pendingDeliveries.length + openQuarantined.length;
        result.ingest_triage = {
          unmapped_hook_deliveries_count: pendingDeliveries.length,
          open_quarantined_records_count: openQuarantined.length,
          next_tools: ['list_hook_deliveries', 'manage_field_mapping', 'resolve_quarantined_record'],
        };
      }

      return textResult({ total_pending: totalPending, ...result });
    }),
  );

  server.registerTool(
    'search_workspace',
    {
      title: 'Search across all entities in the workspace',
      description:
        'Performs a single case-insensitive substring search across metrics, schemas, boards, goals, segments, win rules, and (where permitted) plugins, Ad Studio briefs, and campaign automation targets.',
      inputSchema: toolInputSchema({
        query: z.string().min(1).describe('Search query string matched against names, descriptions, and ids.'),
        types: z
          .array(z.enum(['metrics', 'schemas', 'boards', 'goals', 'segments', 'win_rules', 'plugins', 'ad_briefs', 'automation_targets']))
          .optional()
          .describe('Optional subset of entity types to search; omit to search every permitted type.'),
        limit_per_type: z.number().int().min(1).max(25).optional().describe('Maximum matches returned per entity type (default 5).'),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'search_workspace', async (args: any) => {
      const a = args as { query: string; types?: string[]; limit_per_type?: number };
      const needle = a.query.trim().toLowerCase();
      if (!needle) return errorResult('query must not be empty.');
      const limit = a.limit_per_type ?? 5;
      const wanted = new Set(
        a.types && a.types.length > 0
          ? a.types
          : ['metrics', 'schemas', 'boards', 'goals', 'segments', 'win_rules', 'plugins', 'ad_briefs', 'automation_targets'],
      );
      const perms = await resolveCallerPermissions(auth);
      const matches: Record<string, unknown[]> = {};

      const hit = (...parts: Array<string | undefined | null>) =>
        parts.some((p) => typeof p === 'string' && p.toLowerCase().includes(needle));

      const tasks: Promise<void>[] = [];

      if (wanted.has('metrics')) {
        tasks.push(
          listMetricDefinitionsForProject(auth.organizationId, auth.projectId).then((items) => {
            matches.metrics = items
              .filter((m) => hit(m.name, m.id))
              .slice(0, limit)
              .map((m) => ({ id: m.id, name: m.name, status: m.status, version: m.version }));
          }),
        );
      }
      if (wanted.has('schemas')) {
        tasks.push(
          listSchemaDefinitionsForProject(auth.organizationId, auth.projectId).then((items) => {
            matches.schemas = items
              .filter((s) => hit(s.name, s.kind, s.id))
              .slice(0, limit)
              .map((s) => ({ id: s.id, kind: s.kind, name: s.name, status: s.status, version: s.version }));
          }),
        );
      }
      if (wanted.has('boards')) {
        tasks.push(
          listBoardsForProject(auth.organizationId, auth.projectId).then((items) => {
            matches.boards = items
              .filter((b) => hit(b.name, b.id))
              .slice(0, limit)
              .map((b) => ({ id: b.id, name: b.name, tile_count: b.tiles?.length ?? 0 }));
          }),
        );
      }
      if (wanted.has('goals')) {
        tasks.push(
          listGoalsForProject(auth.organizationId, auth.projectId).then((items) => {
            matches.goals = items
              .filter((g) => hit(g.name, g.metric_name, g.id))
              .slice(0, limit)
              .map((g) => ({ id: g.id, name: g.name, metric_name: g.metric_name, status: g.status }));
          }),
        );
      }
      if (wanted.has('segments')) {
        tasks.push(
          listSegmentsForProject(auth.organizationId, auth.projectId).then((items) => {
            matches.segments = items
              .filter((s) => hit(s.name, s.schema_name, s.id))
              .slice(0, limit)
              .map((s) => ({ id: s.id, name: s.name, schema_name: s.schema_name, status: s.status }));
          }),
        );
      }
      if (wanted.has('win_rules')) {
        tasks.push(
          listWinRulesForProject(auth.organizationId, auth.projectId).then((items) => {
            matches.win_rules = items
              .filter((w) => hit(w.name, w.schema_name, w.id))
              .slice(0, limit)
              .map((w) => ({ id: w.id, name: w.name, schema_name: w.schema_name, active: w.active }));
          }),
        );
      }
      if (wanted.has('plugins') && perms.has('plugin.install')) {
        tasks.push(
          listPluginInstallsForProject(auth.organizationId, auth.projectId).then((items) => {
            matches.plugins = items
              .filter((p) => hit(p.plugin_id, p.id, p.status))
              .slice(0, limit)
              .map((p) => ({ id: p.id, plugin_id: p.plugin_id, status: p.status }));
          }),
        );
      }
      if (wanted.has('ad_briefs') && perms.has('ai.use')) {
        tasks.push(
          listAdStudioBriefs(auth.organizationId, auth.projectId).then((items) => {
            matches.ad_briefs = items
              .filter((b) => hit(b.name, b.product_description, b.landing_page_url, b.id))
              .slice(0, limit)
              .map((b) => ({ id: b.id, name: b.name, objective: b.objective, language: b.language }));
          }),
        );
      }
      if (wanted.has('automation_targets') && (perms.has('automation.execute') || perms.has('automation.approve'))) {
        tasks.push(
          listAutomationTargetStatesForProject(auth.organizationId, auth.projectId).then((items) => {
            matches.automation_targets = items
              .filter((t) => hit(t.label, t.campaign_resource_name, t.id))
              .slice(0, limit)
              .map((t) => ({ id: t.id, label: t.label, daily_budget_usd: t.daily_budget_usd }));
          }),
        );
      }

      await Promise.all(tasks);
      const totalHits = Object.values(matches).reduce((acc, arr) => acc + arr.length, 0);
      return textResult({ query: a.query.trim(), total_hits: totalHits, matches });
    }),
  );

  server.registerTool(
    'get_customer_360',
    {
      title: 'Get Customer 360 profile, wins, and billing activity',
      description:
        'Combines entity lookup (warehouse Customer 360 when configured), recent matching win events, and recent billing signals for a customer id, email, or name. Redacts schema-declared PII fields unless the caller holds "pii.read".',
      inputSchema: toolInputSchema({
        query: z.string().min(1).describe('Customer id, email, name, or keyword to look up.'),
        schema_name: z.string().optional().describe('Optional entity schema name to restrict warehouse entity lookup (e.g. "customer").'),
        environment: z.string().optional().describe('Optional environment name or id (API keys remain scoped to their bound environment).'),
        limit: z.number().int().min(1).max(25).optional().describe('Maximum matching customers/events per section (default 10).'),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'get_customer_360', async (args: any) => {
      const a = args as { query: string; schema_name?: string; environment?: string; limit?: number };
      const trimmed = a.query.trim();
      if (!trimmed) return errorResult('query must not be empty.');
      const resolvedEnv = a.environment || auth.environmentId ? await resolveTargetEnvironment(auth, a.environment) : null;
      if (resolvedEnv && 'error' in resolvedEnv) return resolvedEnv.error;

      const limit = a.limit ?? 10;
      const [perms, schemas, wins, billingEvents] = await Promise.all([
        resolveCallerPermissions(auth),
        listSchemaDefinitionsForProject(auth.organizationId, auth.projectId),
        listRecentWinEventsForProject(auth.organizationId, auth.projectId, 100, resolvedEnv?.environmentId),
        listRecentBillingEventsForProject(auth.organizationId, auth.projectId, 100),
      ]);

      const hasPiiRead = perms.has('pii.read');
      const piiFields = collectPiiFieldNames(schemas, a.schema_name);

      let warehouseSection: Record<string, unknown>;
      try {
        const page = await searchProjectCustomers({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          query: trimmed,
          schemaName: a.schema_name,
          limit,
          environmentId: resolvedEnv?.environmentId,
        });
        warehouseSection = {
          available: true,
          empty_reason: page.emptyReason ?? null,
          has_more: page.hasMore,
          entities: page.results.map((entity) => {
            const { data, redactedFields } = redactPropertiesBySchemas(entity.properties, piiFields, hasPiiRead);
            return {
              entity_id: entity.entityId,
              schema_name: entity.schemaName,
              last_seen_at: entity.lastSeenAt,
              properties: data,
              ...(redactedFields.length > 0 ? { redacted_pii_fields: redactedFields } : {}),
            };
          }),
        };
      } catch (err) {
        if (err instanceof WarehouseNotConfiguredError || err instanceof ProjectQueryQuotaExceededError) {
          warehouseSection = {
            available: false,
            reason: err instanceof WarehouseNotConfiguredError ? 'warehouse_not_configured' : 'quota_exceeded',
            entities: [],
          };
        } else {
          throw err;
        }
      }

      const needle = trimmed.toLowerCase();
      const matchedWins = wins
        .filter((w) => w.client_id.toLowerCase().includes(needle) || w.win_rule_name.toLowerCase().includes(needle))
        .slice(0, limit)
        .map((w) => ({
          id: w.id,
          win_rule_name: w.win_rule_name,
          schema_name: w.schema_name,
          client_id: w.client_id,
          occurred_at: w.occurred_at,
        }));

      const matchedBilling = billingEvents
        .filter((ev) => ev.client_id.toLowerCase().includes(needle) || JSON.stringify(ev.payload ?? {}).toLowerCase().includes(needle))
        .slice(0, limit)
        .map((ev) => {
          const rawPayload = ev.payload && typeof ev.payload === 'object' ? (ev.payload as Record<string, unknown>) : {};
          const { data: safePayload } = redactPropertiesBySchemas(rawPayload, piiFields, hasPiiRead);
          return {
            id: ev.id,
            schema_name: ev.schema_name,
            client_id: ev.client_id,
            landed_at: ev.landed_at,
            payload: safePayload,
          };
        });

      return textResult({
        query: trimmed,
        pii_read_granted: hasPiiRead,
        entities: warehouseSection,
        recent_wins: matchedWins,
        recent_billing_events: matchedBilling,
      });
    }),
  );

  server.registerTool(
    'diagnose_tracking_end_to_end',
    {
      title: 'Run end-to-end tracking, schema, pipeline, and warehouse diagnostic',
      description:
        'Inspects live installation verification, setup requirements per environment, tracking alerts, broken metric definitions, customer coverage, and (with "ingest.write") unmapped webhooks, open quarantine errors, pipeline backlog, and warehouse freshness, outputting prioritized fix steps.',
      inputSchema: toolInputSchema({
        environment: z.string().optional().describe('Optional focus environment name or id (API keys remain scoped to their bound environment).'),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'diagnose_tracking_end_to_end', async (args: any) => {
      const a = args as { environment?: string };
      const resolvedEnv = await resolveTargetEnvironment(auth, a.environment);
      if ('error' in resolvedEnv) return resolvedEnv.error;

      const [perms, setupHealth, verification, alerts, metricProblems, schemas] = await Promise.all([
        resolveCallerPermissions(auth),
        evaluateProjectSetupHealth({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          ...(auth.environmentId ? { environmentId: auth.environmentId } : {}),
        }),
        verifyInstallationForEnvironment({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          environmentId: resolvedEnv.environmentId,
        }),
        listActiveTrackingAlertsForProject(auth.organizationId, auth.projectId),
        auditMetricCatalogHealth(auth.organizationId, auth.projectId),
        listSchemaDefinitionsForProject(auth.organizationId, auth.projectId),
      ]);

      let customerCoverage: Record<string, unknown>;
      try {
        customerCoverage = {
          available: true,
          ...(await getCustomerEntityCoverage({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            environmentId: resolvedEnv.environmentId,
            customerEntitySchemas: activeSchemaNamesForKind(schemas, 'entity'),
          })),
        };
      } catch (err) {
        customerCoverage = {
          available: false,
          reason: err instanceof WarehouseNotConfiguredError ? 'warehouse_not_configured' : 'unavailable',
        };
      }

      const recommendations: Array<{ priority: string; issue: string; suggested_tool: string }> = [];
      const focusHealth = setupHealth.environments.find((e) => e.environmentId === resolvedEnv.environmentId) ?? setupHealth.environments[0];
      if (focusHealth) {
        for (const req of focusHealth.requirements) {
          if (req.status === 'error') {
            recommendations.push({
              priority: 'high',
              issue: `Requirement "${req.requirementId}" has rejected records in quarantine (${req.quarantineReasons.join(', ') || 'validation error'}).`,
              suggested_tool: 'list_quarantined_records / resolve_quarantined_record',
            });
          } else if (req.status === 'gap') {
            recommendations.push({
              priority: 'medium',
              issue: `Requirement "${req.requirementId}" has not received any accepted records in "${focusHealth.environmentName}".`,
              suggested_tool: 'audit_installation_gaps / ingest_records',
            });
          }
        }
      }
      for (const prob of metricProblems) {
        recommendations.push({
          priority: 'high',
          issue: `Metric "${prob.name}" cannot query cleanly: ${prob.reasons.join(' ')}`,
          suggested_tool: 'evolve_metric',
        });
      }
      for (const alert of alerts) {
        recommendations.push({
          priority: 'high',
          issue: `Schema "${alert.schema_name}" went silent since ${alert.last_seen_at}.`,
          suggested_tool: 'check_tracking_alerts',
        });
      }

      let ingestOps: Record<string, unknown> | null = null;
      if (perms.has('ingest.write')) {
        const [deliveries, quarantined, queued, failed, runs, freshness] = await Promise.all([
          listHookDeliveriesForProject(auth.organizationId, auth.projectId),
          listQuarantinedRecordsForProject(auth.organizationId, auth.projectId, 50, resolvedEnv.environmentId),
          listQueuedPipelineMessagesForProject(auth.organizationId, auth.projectId, 50, resolvedEnv.environmentId),
          listFailedPipelineMessagesForProject(auth.organizationId, auth.projectId, 50, resolvedEnv.environmentId),
          listOrchestrationRunsForProject(auth.organizationId, auth.projectId, 10),
          getWarehouseFreshnessForProject({ organizationId: auth.organizationId, projectId: auth.projectId }),
        ]);
        const openQuarantined = quarantined.filter((q) => q.status === 'quarantined');
        const unmappedDeliveries = deliveries.filter((d) => d.status === 'pending');
        if (failed.length > 0) {
          recommendations.push({ priority: 'high', issue: `${failed.length} pipeline message(s) failed warehouse landing.`, suggested_tool: 'recover_pipeline_messages (replay_failed)' });
        }
        if (queued.length > 0) {
          recommendations.push({ priority: 'medium', issue: `${queued.length} pipeline message(s) queued for warehouse landing.`, suggested_tool: 'recover_pipeline_messages (sweep_queued)' });
        }
        if (unmappedDeliveries.length > 0) {
          recommendations.push({ priority: 'medium', issue: `${unmappedDeliveries.length} inbound webhook delivery(s) waiting for mapping or triage.`, suggested_tool: 'list_hook_deliveries / manage_field_mapping' });
        }
        ingestOps = {
          unmapped_hook_deliveries: unmappedDeliveries.length,
          open_quarantined_records: openQuarantined.length,
          queued_pipeline_messages: queued.length,
          failed_pipeline_messages: failed.length,
          latest_orchestration_run: runs[0] ?? null,
          warehouse_freshness: freshness,
        };
      }

      return textResult({
        environment: resolvedEnv,
        verification,
        setup_health: focusHealth ?? null,
        active_tracking_alerts: alerts,
        broken_metrics: metricProblems,
        customer_coverage: customerCoverage,
        ...(ingestOps ? { ingest_ops: ingestOps } : {}),
        action_plan: recommendations,
      });
    }),
  );

  server.registerTool(
    'get_executive_digest',
    {
      title: 'Generate executive growth & operations digest',
      description:
        'Builds a structured leadership briefing in one call: active goal pace, top warnings & recent wins, campaign spend/payback summary, Growth Pilot status (when permitted), and pending decisions count.',
      inputSchema: toolInputSchema({
        insights_limit: z.number().int().min(1).max(30).optional().describe('Maximum insights to include (default 10).'),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'get_executive_digest', async (args: any) => {
      const a = args as { insights_limit?: number };
      const [perms, goals, units, insights] = await Promise.all([
        resolveCallerPermissions(auth),
        listGoalsForProject(auth.organizationId, auth.projectId),
        resolveMetricDisplayUnits(auth.organizationId, auth.projectId),
        listProjectInsights({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          environmentId: auth.environmentId,
          limit: a.insights_limit ?? 10,
        }),
      ]);

      const activeGoals = goals.filter((g) => g.status === 'active');
      const goalDigest = await Promise.all(
        activeGoals.map(async (goal) => {
          let outcome: Awaited<ReturnType<typeof queryGoalProgress>> | null = null;
          try {
            outcome = await queryGoalProgress({ organizationId: auth.organizationId, projectId: auth.projectId, goal });
          } catch (err) {
            if (!(err instanceof WarehouseNotConfiguredError) && !(err instanceof ProjectQueryQuotaExceededError)) {
              throw err;
            }
          }
          return {
            id: goal.id,
            name: goal.name,
            metric_name: goal.metric_name,
            target_value: goal.target_value,
            unit: units[goal.metric_name] ?? { kind: 'number' as const },
            pace: outcome && outcome.ok ? outcome.progress.status : null,
            actual: outcome && outcome.ok ? outcome.actualValue : null,
            projected: outcome && outcome.ok ? outcome.progress.projectedFinalValue : null,
            unavailable_reason: outcome && !outcome.ok ? outcome.reason : !outcome ? 'warehouse_unavailable' : null,
          };
        }),
      );

      let paybackOverview: Record<string, unknown> | null = null;
      try {
        paybackOverview = {
          available: true,
          ...(await getPaybackOverviewForProject(
            auth.organizationId,
            auth.projectId,
            auth.environmentId ? { environmentId: auth.environmentId } : undefined,
          )),
        };
      } catch (err) {
        if (err instanceof WarehouseNotConfiguredError || err instanceof ProjectQueryQuotaExceededError) {
          paybackOverview = { available: false, reason: err instanceof WarehouseNotConfiguredError ? 'warehouse_not_configured' : 'quota_exceeded' };
        }
      }

      let growthPilotSummary: Record<string, unknown> | null = null;
      let pendingPilotCount = 0;
      if (perms.has('ai.use')) {
        const snap = await loadGrowthPilotSnapshot(auth.organizationId, auth.projectId, 10);
        pendingPilotCount = snap.pilot ? snap.proposals.filter((p) => p.status === 'pending').length : 0;
        growthPilotSummary = snap.pilot
          ? { status: snap.pilot.status, paused: snap.pilot.status === 'paused', targets_count: snap.targets.length, pending_proposals_count: pendingPilotCount }
          : { status: 'not_started' };
      }

      let pendingAutomationCount = 0;
      if (perms.has('automation.approve') || perms.has('automation.execute')) {
        const actions = await listAutomationActionsForProject(auth.organizationId, auth.projectId);
        pendingAutomationCount = actions.filter((act) => act.status === 'awaiting_approval').length;
      }

      return textResult({
        generated_at: new Date().toISOString(),
        active_goals_count: activeGoals.length,
        goals: goalDigest,
        insights,
        campaign_ops_payback: paybackOverview,
        ...(growthPilotSummary ? { growth_pilot: growthPilotSummary } : {}),
        pending_decisions: {
          automation_actions: pendingAutomationCount,
          growth_pilot_proposals: pendingPilotCount,
        },
      });
    }),
  );
}
