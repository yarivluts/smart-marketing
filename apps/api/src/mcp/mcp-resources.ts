import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  auditMetricCatalogHealth,
  evaluateProjectSetupHealth,
  getAdStudioBrandKit,
  getConfirmedFunnelSteps,
  listActiveTrackingAlertsForProject,
  listAdShareFeedbackForProject,
  listAdShareProposals,
  listAdStudioBriefs,
  listAutomationActionsForProject,
  listBoardsForProject,
  listEnvironmentsForProject,
  listGoalsForProject,
  listHookDeliveriesForProject,
  listMetricDefinitionsForProject,
  listOrgProjects,
  listPendingAttachmentsForOrg,
  listQuarantinedRecordsForProject,
  listSchemaDefinitionsForProject,
  listSegmentsForProject,
  listWinRulesForProject,
  resolveMetricDisplayUnits,
} from '@growthos/firebase-orm-models';
import { mcpCallerHasPermission } from './mcp-act-authorization';
import type { McpAuthContext } from './mcp-auth.guard';
import { loadGrowthPilotSnapshot } from './mcp-growth-pilot-tools';
import {
  actorId,
  insufficientPermissionMessage,
  recordMcpAudit,
  resolveCallerPermissions,
} from './mcp-helpers';

/**
 * Live `growthos://project/*` MCP Resources so AI clients can attach current project context
 * (overview, capabilities, schemas, metrics, goals, boards, setup health, pending approvals,
 * Ad Studio briefs/brand kit, and Growth Pilot status) directly into prompts.
 *
 * Security invariants:
 * - Connection-scoped `mcp.read` applies to non-AI project resources; AI resources explicitly
 *   re-check `ai.use` via `mcpCallerHasPermission` before reading or returning data.
 * - Every resource read is recorded in the org's tamper-evident audit log via `recordMcpAudit`.
 * - Secrets, key hashes, tokens, and large raw binary blobs are never returned.
 */

export const MCP_RESOURCE_URIS = [
  'growthos://project/overview',
  'growthos://project/capabilities',
  'growthos://project/schemas',
  'growthos://project/metrics',
  'growthos://project/goals',
  'growthos://project/boards',
  'growthos://project/setup-health',
  'growthos://project/pending-approvals',
  'growthos://project/ad-studio/briefs',
  'growthos://project/ad-studio/brand-kit',
  'growthos://project/growth-pilot/status',
] as const;

function jsonResourceResult(uriHref: string, payload: unknown) {
  return {
    contents: [
      {
        uri: uriHref,
        mimeType: 'application/json',
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

export function registerMcpResources(server: McpServer, auth: McpAuthContext): void {
  const auditedRead = async (
    resourceUri: string,
    summary: string,
    loader: () => Promise<unknown>,
    requiredPermission?: 'ai.use',
  ) => {
    if (requiredPermission && !(await mcpCallerHasPermission(auth, requiredPermission))) {
      await recordMcpAudit(auth, {
        action: 'mcp.resource_read_denied',
        targetType: 'mcp_resource',
        targetId: resourceUri,
        summary: `Denied read of ${resourceUri}: missing ${requiredPermission}`,
      });
      throw new Error(insufficientPermissionMessage(auth, requiredPermission));
    }
    const data = await loader();
    await recordMcpAudit(auth, {
      action: 'mcp.resource_read',
      targetType: 'mcp_resource',
      targetId: resourceUri,
      summary,
    });
    return jsonResourceResult(resourceUri, data);
  };

  server.registerResource(
    'project_overview',
    'growthos://project/overview',
    {
      title: 'Project Overview',
      description: 'Live snapshot of project settings, environments, funnel steps, resource counts, and setup health.',
      mimeType: 'application/json',
    },
    (uri) =>
      auditedRead(uri.href, 'Read project overview resource', async () => {
        const [projects, environments, funnelSteps, schemas, metrics, boards, goals, segments, winRules, setupHealth] =
          await Promise.all([
            listOrgProjects(auth.organizationId, { includeArchived: true }),
            listEnvironmentsForProject(auth.organizationId, auth.projectId),
            getConfirmedFunnelSteps(auth.organizationId, auth.projectId),
            listSchemaDefinitionsForProject(auth.organizationId, auth.projectId),
            listMetricDefinitionsForProject(auth.organizationId, auth.projectId),
            listBoardsForProject(auth.organizationId, auth.projectId),
            listGoalsForProject(auth.organizationId, auth.projectId),
            listSegmentsForProject(auth.organizationId, auth.projectId),
            listWinRulesForProject(auth.organizationId, auth.projectId),
            evaluateProjectSetupHealth({
              organizationId: auth.organizationId,
              projectId: auth.projectId,
              ...(auth.environmentId ? { environmentId: auth.environmentId } : {}),
            }),
          ]);
        const project = projects.find((p) => p.id === auth.projectId);
        return {
          project: project
            ? {
                id: project.id,
                name: project.name,
                vertical: project.vertical ?? null,
                currency: project.currency ?? 'USD',
                timezone: project.timezone ?? 'UTC',
                archived_at: project.archived_at ?? null,
              }
            : { id: auth.projectId },
          environments: environments.map((e) => ({ id: e.id, name: e.name })),
          funnel_steps: funnelSteps,
          counts: {
            active_schemas: schemas.filter((s) => s.status === 'active').length,
            active_metrics: metrics.filter((m) => m.status === 'active').length,
            boards: boards.length,
            goals: goals.length,
            segments: segments.length,
            win_rules: winRules.length,
          },
          setup_health: setupHealth.environments.map((e) => ({
            environment_id: e.environmentId,
            environment_name: e.environmentName,
            score: e.score,
            connected_count: e.connectedCount,
            total_count: e.totalCount,
          })),
        };
      }),
  );

  server.registerResource(
    'project_capabilities',
    'growthos://project/capabilities',
    {
      title: 'Caller Identity & Capabilities',
      description: 'Live authenticated principal, environment binding, and effective permissions for this MCP connection.',
      mimeType: 'application/json',
    },
    (uri) =>
      auditedRead(uri.href, 'Read MCP caller capabilities resource', async () => {
        const [perms, environments] = await Promise.all([
          resolveCallerPermissions(auth),
          listEnvironmentsForProject(auth.organizationId, auth.projectId),
        ]);
        const boundEnv = auth.environmentId ? environments.find((e) => e.id === auth.environmentId) : null;
        return {
          principal_kind: auth.principalKind,
          actor_id: actorId(auth),
          organization_id: auth.organizationId,
          project_id: auth.projectId,
          environment: boundEnv ? { id: boundEnv.id, name: boundEnv.name } : 'project_wide',
          permissions: [...perms].sort(),
        };
      }),
  );

  server.registerResource(
    'project_schemas',
    'growthos://project/schemas',
    {
      title: 'Project Event, Entity & Measure Schemas',
      description: 'All active schemas and field definitions registered for this project.',
      mimeType: 'application/json',
    },
    (uri) =>
      auditedRead(uri.href, 'Read project schemas resource', async () => {
        const schemas = await listSchemaDefinitionsForProject(auth.organizationId, auth.projectId);
        return {
          schemas: schemas.filter((s) => s.status === 'active').map((s) => ({
            id: s.id,
            kind: s.kind,
            name: s.name,
            version: s.version,
            field_defs: s.field_defs,
          })),
        };
      }),
  );

  server.registerResource(
    'project_metrics',
    'growthos://project/metrics',
    {
      title: 'Project Metrics Catalog',
      description: 'All active metric definitions, display units, and catalog health warnings.',
      mimeType: 'application/json',
    },
    (uri) =>
      auditedRead(uri.href, 'Read project metrics catalog resource', async () => {
        const [metrics, units, healthProblems] = await Promise.all([
          listMetricDefinitionsForProject(auth.organizationId, auth.projectId),
          resolveMetricDisplayUnits(auth.organizationId, auth.projectId),
          auditMetricCatalogHealth(auth.organizationId, auth.projectId),
        ]);
        return {
          metrics: metrics
            .filter((m) => m.status === 'active')
            .map((m) => ({
              id: m.id,
              name: m.name,
              version: m.version,
              definition_kind: m.definition_kind,
              aggregation: m.aggregation ?? null,
              formula: m.formula ?? null,
              dimensions: m.dimensions,
              unit: units[m.name] ?? { kind: 'number' },
            })),
          health_problems: healthProblems,
        };
      }),
  );

  server.registerResource(
    'project_goals',
    'growthos://project/goals',
    {
      title: 'Project Goals',
      description: 'All KPI goals defined for this project with targets, dates, rhythm, and status.',
      mimeType: 'application/json',
    },
    (uri) =>
      auditedRead(uri.href, 'Read project goals resource', async () => {
        const goals = await listGoalsForProject(auth.organizationId, auth.projectId);
        return { goals };
      }),
  );

  server.registerResource(
    'project_boards',
    'growthos://project/boards',
    {
      title: 'Project Boards',
      description: 'All dashboard boards configured in this project with tile layouts and metric bindings.',
      mimeType: 'application/json',
    },
    (uri) =>
      auditedRead(uri.href, 'Read project boards resource', async () => {
        const boards = await listBoardsForProject(auth.organizationId, auth.projectId);
        return { boards };
      }),
  );

  server.registerResource(
    'project_setup_health',
    'growthos://project/setup-health',
    {
      title: 'Project Setup Health & Alerts',
      description: 'Environment-by-environment tracking requirement status and active silent-schema alerts.',
      mimeType: 'application/json',
    },
    (uri) =>
      auditedRead(uri.href, 'Read project setup health resource', async () => {
        const [report, alerts] = await Promise.all([
          evaluateProjectSetupHealth({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            ...(auth.environmentId ? { environmentId: auth.environmentId } : {}),
          }),
          listActiveTrackingAlertsForProject(auth.organizationId, auth.projectId),
        ]);
        return { setup_health: report, active_tracking_alerts: alerts };
      }),
  );

  server.registerResource(
    'project_pending_approvals',
    'growthos://project/pending-approvals',
    {
      title: 'Pending Approvals Summary',
      description: 'Permission-filtered summary of pending automation actions, Growth Pilot proposals, Ad Studio feedback, resource requests, and ingest triage items.',
      mimeType: 'application/json',
    },
    (uri) =>
      auditedRead(uri.href, 'Read pending approvals resource', async () => {
        const perms = await resolveCallerPermissions(auth);
        const summary: Record<string, unknown> = { permissions: [...perms].sort() };
        if (perms.has('automation.approve') || perms.has('automation.execute')) {
          const actions = await listAutomationActionsForProject(auth.organizationId, auth.projectId);
          summary.automation_awaiting_approval = actions.filter((a) => a.status === 'awaiting_approval').length;
        }
        if (perms.has('ai.use')) {
          const [pilotSnap, feedback, proposals] = await Promise.all([
            loadGrowthPilotSnapshot(auth.organizationId, auth.projectId, 10),
            listAdShareFeedbackForProject(auth.organizationId, auth.projectId),
            listAdShareProposals(auth.organizationId, auth.projectId),
          ]);
          summary.growth_pilot_pending_proposals = (pilotSnap.proposals ?? []).filter((p) => p.status === 'pending').length;
          summary.ad_studio_open_feedback = feedback.filter((f) => f.status === 'open').length;
          summary.ad_studio_pending_proposals = proposals.filter((p) => p.status === 'pending').length;
        }
        if (perms.has('resources.manage')) {
          const pendingAtts = await listPendingAttachmentsForOrg(auth.organizationId);
          summary.org_pending_resource_attachments = pendingAtts.length;
        }
        if (perms.has('ingest.write')) {
          const [deliveries, quarantined] = await Promise.all([
            listHookDeliveriesForProject(auth.organizationId, auth.projectId),
            listQuarantinedRecordsForProject(auth.organizationId, auth.projectId, 100, auth.environmentId),
          ]);
          summary.pending_hook_deliveries = deliveries.filter((d) => d.status === 'pending').length;
          summary.quarantined_records = quarantined.filter((q) => q.status === 'quarantined').length;
        }
        return summary;
      }),
  );

  server.registerResource(
    'ad_studio_briefs',
    'growthos://project/ad-studio/briefs',
    {
      title: 'Ad Studio Briefs',
      description: 'All Ad Studio campaign briefs and readiness metadata in this project. Requires "ai.use".',
      mimeType: 'application/json',
    },
    (uri) =>
      auditedRead(
        uri.href,
        'Read Ad Studio briefs resource',
        async () => {
          const briefs = await listAdStudioBriefs(auth.organizationId, auth.projectId);
          return {
            briefs: briefs.map((b) => ({
              id: b.id,
              name: b.name,
              objective: b.objective,
              product_description: b.product_description,
              language: b.language,
              landing_page_url: b.landing_page_url ?? null,
              narrator_voice: b.narrator_voice?.preset ?? null,
              site_page_count: b.site_pages?.length ?? 0,
              has_script: (b.scenes?.length ?? 0) > 0,
              has_images: (b.image_concepts?.length ?? 0) > 0,
              has_search_ad: Boolean(b.search_ad),
            })),
          };
        },
        'ai.use',
      ),
  );

  server.registerResource(
    'ad_studio_brand_kit',
    'growthos://project/ad-studio/brand-kit',
    {
      title: 'Ad Studio Brand Kit',
      description: 'Project Brand Kit settings (name, slogan, tone of voice, avoided words, colors, logo status). Requires "ai.use".',
      mimeType: 'application/json',
    },
    (uri) =>
      auditedRead(
        uri.href,
        'Read Ad Studio Brand Kit resource',
        async () => {
          const kit = await getAdStudioBrandKit(auth.organizationId, auth.projectId);
          return {
            brand_name: kit.brandName,
            slogan: kit.slogan,
            tone_of_voice: kit.toneOfVoice,
            avoid_words: kit.avoidWords,
            colors: kit.colors,
            has_logo: Boolean(kit.logo),
            mime_type: kit.logo?.mimeType ?? null,
            last_changed_on: kit.lastChangedOn,
          };
        },
        'ai.use',
      ),
  );

  server.registerResource(
    'growth_pilot_status',
    'growthos://project/growth-pilot/status',
    {
      title: 'Growth Pilot Status & Proposals',
      description: 'Autonomous Growth Pilot status, discovered pages, targets, pending proposals, and recent activity. Requires "ai.use".',
      mimeType: 'application/json',
    },
    (uri) =>
      auditedRead(
        uri.href,
        'Read Growth Pilot status resource',
        async () => loadGrowthPilotSnapshot(auth.organizationId, auth.projectId, 25),
        'ai.use',
      ),
  );
}
