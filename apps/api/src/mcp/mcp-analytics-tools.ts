/* eslint-disable @typescript-eslint/no-explicit-any -- matches mcp-tools.ts toolInputSchema callback pattern. */
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  assignSegmentOwner,
  BoardNotFoundError,
  checkFirmographicCompositionAlertsForProject,
  checkQualityMixAlertsForProject,
  checkTrackingAlertsForProject,
  countSegmentMembers,
  createBoard,
  createRepCollectionEntry,
  createWinRule,
  CrmWebhookCredentialConfigError,
  deleteBoard,
  deleteRepCollectionEntry,
  deleteSegment,
  deleteWinRule,
  getBillingRecoveryForProject,
  getBoard,
  getCancellationReasonCodeBreakdownForProject,
  getCancellationReasonDimensionBreakdownForProject,
  getCancellationReasonThemeDigestForProject,
  getCustomerEntityCoverage,
  getDemoFunnelForProject,
  getExperimentResultsForProject,
  getFeedbackThemeDigestForProject,
  getFirmographicCompositionDimensionBreakdownForProject,
  getFirmographicIndustryBreakdownForProject,
  getGoal,
  getLandingPageResults,
  getNpsDimensionBreakdownForProject,
  getNpsOverviewForProject,
  getSignupQualityScoreAdjustedMetricsForProject,
  getSignupQualityScoreDimensionBreakdownForProject,
  getSignupQualityScoreOverviewForProject,
  getSupportLeaderboardForProject,
  getTrialPipelineSummary,
  GoalNotFoundError,
  GoogleCustomerMatchCredentialConfigError,
  InvalidBoardError,
  InvalidGoalError,
  InvalidRepCollectionEntryError,
  InvalidSegmentError,
  InvalidWinRuleError,
  listActionPluginInstallsForProject,
  listActiveFirmographicCompositionAlertsForProject,
  listActiveQualityMixAlertsForProject,
  listBillingCollectionSignalsForProject,
  listBoardsForProject,
  listCrmSyncRunsForSegment,
  listRecentBillingEventsForProject,
  listRecentChurnedSubscriptionsForProject,
  listRecentDunningSubscriptionsForProject,
  listRecentRecordsForSchemas,
  listRecentWinEventsForProject,
  listRepCollectionEntriesForProject,
  listSchemaDefinitionsForProject,
  listSegmentMembers,
  listSegmentsForProject,
  listWinEventsSince,
  MetaAudienceCredentialConfigError,
  NotAnActionPluginError,
  PluginInstallNotActiveError,
  PluginInstallNotFoundError,
  PluginManifestNotFoundError,
  ProjectNotFoundError,
  queryBoardTiles,
  RepCollectionEntryNotFoundError,
  resolveBoardDateRange,
  saveBoardTiles,
  SegmentMembersUnavailableError,
  SegmentNotFoundError,
  suggestSegments,
  syncSegmentToCrm,
  UnsupportedSinkPluginError,
  updateBoardSettings,
  updateGoal,
  updateGoalDefinition,
  updateRepCollectionEntry,
  updateSegmentDefinition,
  updateSegmentStatus,
  updateWinRule,
  WinRuleNotFoundError,
  type BoardModel,
  type BoardTile,
  type CancellationReasonBreakdownDimension,
  type FirmographicBreakdownDimension,
  type NpsBreakdownDimension,
  type SignupQualityScoreBreakdownDimension,
} from '@growthos/firebase-orm-models';
import {
  COMPARE_PERIODS,
  isWinRuleFilterOperator,
  isWinType,
  normalizeDateRangeSetting,
  SEGMENT_WORK_LIST_STATUSES,
  type ComparePeriod,
  type CompilerFilter,
  type Permission,
  type SegmentWorkListStatus,
  type WinRuleFilter,
} from '@growthos/shared';
import type { McpAuthContext } from './mcp-auth.guard';
import {
  actorId,
  DESTRUCTIVE_ANNOTATIONS,
  EXTERNAL_WRITE_ANNOTATIONS,
  IDEMPOTENT_WRITE_ANNOTATIONS,
  projectWebUrl,
  READ_ONLY_ANNOTATIONS,
  resolveKmsBestEffort,
  resolveTargetEnvironment,
  runPermissionGatedTool,
  WRITE_ANNOTATIONS,
} from './mcp-helpers';
import { auditedToolHandler, errorResult, textResult, toolInputSchema, type ToolResult } from './mcp-tools';

/**
 * Analytics, Dashboards, Growth Operations & Vertical Intelligence MCP surface:
 * - Boards CRUD + multi-tile query execution
 * - Goal updates (target or full definition)
 * - Segment editing, work-list ownership/status, AI suggestions, member preview, CRM sync, and deletion
 * - Win rules CRUD + win event history
 * - A/B experiment results, rep collections & billing signals
 * - Growth Intelligence reports (billing recovery, churn reasons, trial pipeline, NPS, support leaderboard,
 *   sales demo funnel, signup quality & mix alerts, firmographics, landing page results, customer coverage, raw record feed)
 * - Proactive tracking & mix/composition alert evaluation
 */

function describeAnalyticsToolError(error: unknown): string {
  if (
    error instanceof ProjectNotFoundError ||
    error instanceof BoardNotFoundError ||
    error instanceof GoalNotFoundError ||
    error instanceof SegmentNotFoundError ||
    error instanceof WinRuleNotFoundError ||
    error instanceof RepCollectionEntryNotFoundError ||
    error instanceof PluginInstallNotFoundError ||
    error instanceof PluginManifestNotFoundError
  ) {
    return 'Not found.';
  }
  if (
    error instanceof InvalidBoardError ||
    error instanceof InvalidGoalError ||
    error instanceof InvalidSegmentError ||
    error instanceof InvalidWinRuleError ||
    error instanceof InvalidRepCollectionEntryError
  ) {
    return `Invalid: ${error.reasons.join('; ')}`;
  }
  if (
    error instanceof NotAnActionPluginError ||
    error instanceof UnsupportedSinkPluginError ||
    error instanceof PluginInstallNotActiveError
  ) {
    return error.message;
  }
  if (
    error instanceof CrmWebhookCredentialConfigError ||
    error instanceof MetaAudienceCredentialConfigError ||
    error instanceof GoogleCustomerMatchCredentialConfigError
  ) {
    return `CRM/Audience credential is not configured: ${error.reason}`;
  }
  if (error instanceof SegmentMembersUnavailableError) {
    return error.message;
  }
  throw error;
}

function serializeBoard(board: BoardModel) {
  return {
    id: board.id,
    name: board.name,
    date_range: board.date_range,
    resolved_date_range: resolveBoardDateRange(board.date_range),
    compare: board.compare ?? null,
    global_filters: board.global_filters ?? [],
    tiles: board.tiles ?? [],
    seeded_by_plugin_id: board.seeded_by_plugin_id ?? null,
    updated_at: board.updated_at,
  };
}

export function registerMcpAnalyticsTools(server: McpServer, auth: McpAuthContext): void {
  const run = <Args>(permission: Permission, args: unknown, handler: (args: Args) => Promise<ToolResult>) =>
    runPermissionGatedTool(auth, permission, args, handler, describeAnalyticsToolError);

  server.registerTool(
    'list_boards',
    {
      title: 'List dashboard boards',
      description: 'Lists every dashboard board in this project with its date range, compare period, global filters, and tile definitions. Read-only (`mcp.read`).',
      inputSchema: toolInputSchema({}),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'list_boards', async () => {
      const boards = await listBoardsForProject(auth.organizationId, auth.projectId);
      return textResult({ boards: boards.map(serializeBoard), web_url: projectWebUrl(auth, '/boards') });
    }),
  );

  server.registerTool(
    'get_board',
    {
      title: 'Get a dashboard board and optionally query its tiles',
      description:
        'Returns one board\'s layout and configuration; set include_data: true to also execute every tile query against the warehouse for the board\'s date range and global filters. Read-only (`mcp.read`).',
      inputSchema: toolInputSchema({
        board_id: z.string().min(1).describe('Board id from list_boards.'),
        include_data: z.boolean().optional().describe('Set true to execute every tile query against the warehouse (default false).'),
        environment: z.string().optional().describe('Optional environment name or id when include_data is true (OAuth only).'),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'get_board', async (args: any) => {
      const a = args as { board_id: string; include_data?: boolean; environment?: string };
      const board = await getBoard(auth.organizationId, auth.projectId, a.board_id);
      if (!board) return errorResult('Board not found in this project.');
      let tileData: unknown = null;
      if (a.include_data === true) {
        const env = await resolveTargetEnvironment(auth, a.environment);
        if ('error' in env) return env.error;
        const outcomes = await queryBoardTiles({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          board,
          environmentId: env.environmentId,
        });
        tileData = (board.tiles ?? []).map((tile, idx) => ({ tile_id: tile.id, outcome: outcomes[idx] ?? null }));
      }
      return textResult({
        board: serializeBoard(board),
        tile_data: tileData,
        web_url: projectWebUrl(auth, `/boards/${board.id}`),
      });
    }),
  );

  server.registerTool(
    'create_board',
    {
      title: 'Create a dashboard board',
      description: 'Creates a new dashboard board with rolling default date range. Add tiles afterward using update_board. Requires "dashboards.write".',
      inputSchema: toolInputSchema({
        name: z.string().min(1).describe('Human-readable board name.'),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'create_board', async (args: any) =>
      run<{ name: string }>('dashboards.write', args, async (a) => {
        const board = await createBoard({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          name: a.name,
          createdByUserId: actorId(auth),
        });
        return textResult({ board: serializeBoard(board), web_url: projectWebUrl(auth, `/boards/${board.id}`) });
      }),
    ),
  );

  server.registerTool(
    'update_board',
    {
      title: 'Update board settings and/or tile layout',
      description:
        'Updates a board\'s name, date_range ({ kind: "relative", preset, grain } or { kind: "absolute", start, end, grain }), compare period, global_filters, and/or replaces its tiles array. Requires "dashboards.write".',
      inputSchema: toolInputSchema({
        board_id: z.string().min(1).describe('Board id from list_boards.'),
        name: z.string().optional().describe('New board name.'),
        date_range: z.unknown().optional().describe('Relative or absolute date range object with grain.'),
        compare: z.string().nullable().optional().describe('One of previous_period, previous_year, or null to clear.'),
        global_filters: z.array(z.unknown()).optional().describe('Array of { field, op/operator, value } board-wide filters.'),
        tiles: z.array(z.unknown()).optional().describe('Complete replacement BoardTile[] array ({ id, type, title, layout: { x, y, w, h }, metricNames, dimensions }).'),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'update_board', async (args: any) =>
      run<any>('dashboards.write', args, async (a) => {
        const hasSettings =
          a.name !== undefined || a.date_range !== undefined || a.compare !== undefined || a.global_filters !== undefined;
        if (!hasSettings && a.tiles === undefined) {
          return errorResult('Provide at least one board setting or tiles array.');
        }

        let updated: BoardModel | null = null;
        if (hasSettings) {
          const dateRange = a.date_range !== undefined ? normalizeDateRangeSetting(a.date_range) : undefined;
          if (a.date_range !== undefined && !dateRange) {
            return errorResult('Invalid date_range.');
          }
          if (a.compare !== undefined && a.compare !== null && !(COMPARE_PERIODS as readonly string[]).includes(a.compare)) {
            return errorResult('compare must be previous_period, previous_year, or null.');
          }
          updated = await updateBoardSettings({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            boardId: a.board_id,
            ...(a.name !== undefined ? { name: a.name } : {}),
            ...(dateRange ? { dateRange } : {}),
            ...(a.compare !== undefined ? { compare: a.compare as ComparePeriod | null } : {}),
            ...(a.global_filters !== undefined ? { globalFilters: a.global_filters as CompilerFilter[] } : {}),
            updatedByUserId: actorId(auth),
          });
        }
        if (a.tiles !== undefined) {
          if (!Array.isArray(a.tiles)) return errorResult('tiles must be an array.');
          updated = await saveBoardTiles({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            boardId: a.board_id,
            tiles: a.tiles as BoardTile[],
            updatedByUserId: actorId(auth),
          });
        }
        return textResult({ board: serializeBoard(updated!) });
      }),
    ),
  );

  server.registerTool(
    'delete_board',
    {
      title: 'Delete a dashboard board',
      description: 'Permanently deletes a dashboard board from this project. Requires "dashboards.write".',
      inputSchema: toolInputSchema({
        board_id: z.string().min(1).describe('Board id to delete.'),
      }),
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'delete_board', async (args: any) =>
      run<{ board_id: string }>('dashboards.write', args, async (a) => {
        await deleteBoard(auth.organizationId, auth.projectId, a.board_id, actorId(auth));
        return textResult({ deleted: a.board_id });
      }),
    ),
  );

  server.registerTool(
    'update_goal',
    {
      title: 'Update a goal target or full definition',
      description:
        'Updates an existing goal: pass only target_value (or range_min + range_max) for a quick target update, or any combination of name, metric_name, direction, start_date, deadline, rhythm, owner_person_id to update the full goal definition. Requires "dashboards.write".',
      inputSchema: toolInputSchema({
        goal_id: z.string().min(1).describe('Goal id from list_goals.'),
        name: z.string().optional().describe('Updated goal name.'),
        metric_name: z.string().optional().describe('Updated registered metric name.'),
        direction: z.string().optional().describe('maximize, minimize, or range.'),
        target_value: z.number().optional().describe('Updated target value (for maximize/minimize goals).'),
        range_min: z.number().optional().describe('Updated lower bound (for range goals).'),
        range_max: z.number().optional().describe('Updated upper bound (for range goals).'),
        start_date: z.string().optional().describe('Updated start date (YYYY-MM-DD).'),
        deadline: z.string().optional().describe('Updated deadline (YYYY-MM-DD).'),
        rhythm: z.string().optional().describe('even or work_week_weekend.'),
        owner_person_id: z.string().optional().describe('Updated org person id (from list_org_people).'),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'update_goal', async (args: any) =>
      run<any>('dashboards.write', args, async (a) => {
        const hasDefinitionFields =
          a.name !== undefined ||
          a.metric_name !== undefined ||
          a.direction !== undefined ||
          a.start_date !== undefined ||
          a.deadline !== undefined ||
          a.rhythm !== undefined ||
          a.owner_person_id !== undefined;

        if (!hasDefinitionFields) {
          const updated = await updateGoal({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            goalId: a.goal_id,
            ...(a.target_value !== undefined ? { targetValue: a.target_value } : {}),
            ...(a.range_min !== undefined ? { rangeMin: a.range_min } : {}),
            ...(a.range_max !== undefined ? { rangeMax: a.range_max } : {}),
            updatedByUserId: actorId(auth),
          });
          return textResult({ id: updated.id, name: updated.name, target_value: updated.target_value ?? null, range_min: updated.range_min ?? null, range_max: updated.range_max ?? null });
        }

        const existing = await getGoal(auth.organizationId, auth.projectId, a.goal_id);
        if (!existing) throw new GoalNotFoundError();
        const updated = await updateGoalDefinition({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          goalId: a.goal_id,
          name: a.name ?? existing.name,
          metricName: a.metric_name ?? existing.metric_name,
          direction: a.direction ?? existing.direction,
          targetValue: a.target_value !== undefined ? a.target_value : existing.target_value,
          rangeMin: a.range_min !== undefined ? a.range_min : existing.range_min,
          rangeMax: a.range_max !== undefined ? a.range_max : existing.range_max,
          startDate: a.start_date ?? existing.start_date,
          deadline: a.deadline ?? existing.deadline,
          rhythm: a.rhythm ?? existing.rhythm,
          ownerPersonId: a.owner_person_id ?? existing.owner_person_id,
          updatedByUserId: actorId(auth),
        });
        return textResult({
          id: updated.id,
          name: updated.name,
          metric_name: updated.metric_name,
          direction: updated.direction,
          deadline: updated.deadline,
          owner_person_id: updated.owner_person_id,
        });
      }),
    ),
  );

  server.registerTool(
    'update_segment',
    {
      title: 'Update a segment definition, owner, or work-list status',
      description:
        'Updates a saved segment: assign/unassign owner_person_id (null clears), update work-list status ("open", "in_progress", "done"), and/or edit name/schema_name/filters/event_conditions. Requires "dashboards.write".',
      inputSchema: toolInputSchema({
        segment_id: z.string().min(1).describe('Segment id from list_segments.'),
        owner_person_id: z.string().nullable().optional().describe('Org person id (from list_org_people), or null to unassign.'),
        status: z.string().optional().describe('Work-list status: "open", "in_progress", or "done".'),
        name: z.string().optional().describe('Updated segment name.'),
        schema_name: z.string().optional().describe('Updated registered entity schema name.'),
        filters: z.array(z.unknown()).optional().describe('Updated array of { field, op, value } entity attribute filters.'),
        event_conditions: z.array(z.unknown()).optional().describe('Updated cross-schema { kind, schema_name, filters?, within_days? } conditions.'),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'update_segment', async (args: any) =>
      run<any>('dashboards.write', args, async (a) => {
        const hasDefinition =
          a.name !== undefined || a.schema_name !== undefined || a.filters !== undefined || a.event_conditions !== undefined;
        if (!hasDefinition && a.owner_person_id === undefined && a.status === undefined) {
          return errorResult('Provide at least one field to update (owner_person_id, status, name, schema_name, filters, or event_conditions).');
        }
        let latest;
        if (hasDefinition) {
          const all = await listSegmentsForProject(auth.organizationId, auth.projectId);
          const current = all.find((s) => s.id === a.segment_id);
          if (!current) throw new SegmentNotFoundError();
          const eventConditions =
            a.event_conditions !== undefined
              ? (Array.isArray(a.event_conditions)
                  ? a.event_conditions.map((c: any) => ({
                      kind: c?.kind,
                      schemaName: c?.schema_name ?? c?.schemaName,
                      ...(c?.filters !== undefined ? { filters: c.filters } : {}),
                      ...(c?.within_days !== undefined ? { withinDays: c.within_days } : {}),
                    }))
                  : current.event_conditions)
              : current.event_conditions;
          latest = await updateSegmentDefinition({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            segmentId: a.segment_id,
            name: a.name ?? current.name,
            schemaName: a.schema_name ?? current.schema_name,
            filters: a.filters ?? current.filters,
            eventConditions,
            actorUserId: actorId(auth),
          });
        }
        if (a.owner_person_id !== undefined) {
          latest = await assignSegmentOwner({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            segmentId: a.segment_id,
            ownerPersonId: a.owner_person_id,
            actorUserId: actorId(auth),
          });
        }
        if (a.status !== undefined) {
          if (!(SEGMENT_WORK_LIST_STATUSES as readonly string[]).includes(a.status)) {
            return errorResult(`status must be one of: ${SEGMENT_WORK_LIST_STATUSES.join(', ')}.`);
          }
          latest = await updateSegmentStatus({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            segmentId: a.segment_id,
            status: a.status as SegmentWorkListStatus,
            actorUserId: actorId(auth),
          });
        }
        return textResult({
          id: latest!.id,
          name: latest!.name,
          schema_name: latest!.schema_name,
          status: latest!.status ?? null,
          owner_person_id: latest!.owner_person_id ?? null,
        });
      }),
    ),
  );

  server.registerTool(
    'delete_segment',
    {
      title: 'Delete a saved segment',
      description: 'Deletes a segment definition from this project. Requires "dashboards.write".',
      inputSchema: toolInputSchema({
        segment_id: z.string().min(1).describe('Segment id to delete.'),
      }),
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'delete_segment', async (args: any) =>
      run<{ segment_id: string }>('dashboards.write', args, async (a) => {
        await deleteSegment(auth.organizationId, auth.projectId, a.segment_id, actorId(auth));
        return textResult({ deleted: a.segment_id });
      }),
    ),
  );

  server.registerTool(
    'get_segment_members',
    {
      title: 'Count and list customers matching a segment',
      description:
        'Evaluates a saved segment against the warehouse to return total matching member count and matching customer entity rows (or a typed reason if the warehouse is unavailable). Read-only (`mcp.read`).',
      inputSchema: toolInputSchema({
        segment_id: z.string().min(1).describe('Segment id from list_segments.'),
        limit: z.number().int().positive().max(200).optional().describe('Maximum member rows to return (default 50).'),
        environment: z.string().optional().describe('Optional environment name or id (OAuth only; API keys always query their bound environment).'),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'get_segment_members', async (args: any) => {
      const a = args as { segment_id: string; limit?: number; environment?: string };
      const env = await resolveTargetEnvironment(auth, a.environment);
      if ('error' in env) return env.error;
      try {
        const [countOutcome, listOutcome] = await Promise.all([
          countSegmentMembers({ organizationId: auth.organizationId, projectId: auth.projectId, segmentId: a.segment_id, environmentId: env.environmentId }),
          listSegmentMembers({ organizationId: auth.organizationId, projectId: auth.projectId, segmentId: a.segment_id, environmentId: env.environmentId, limit: a.limit }),
        ]);
        return textResult({ environment: env.environmentName, count: countOutcome, members: listOutcome });
      } catch (err) {
        return errorResult(describeAnalyticsToolError(err));
      }
    }),
  );

  server.registerTool(
    'suggest_segments',
    {
      title: 'Propose customer segments from registered schemas',
      description:
        'Analyzes the project\'s active entity schema fields and event schemas to propose useful actionable segments (does not save anything; pass chosen ones to create_segment). Requires "dashboards.write".',
      inputSchema: toolInputSchema({
        schema_name: z.string().optional().describe('Target entity schema name (default "customer").'),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'suggest_segments', async (args: any) =>
      run<{ schema_name?: string }>('dashboards.write', args, async (a) => {
        const res = await suggestSegments({ organizationId: auth.organizationId, projectId: auth.projectId, schemaName: a.schema_name?.trim() || 'customer' });
        return textResult({ suggestions: res.suggestions });
      }),
    ),
  );

  server.registerTool(
    'sync_segment_to_crm',
    {
      title: 'Push segment members to CRM / Ad Audience or list sync history',
      description:
        'Synchronizes a saved segment\'s live members out through an active action plugin install (CRM webhook, Meta Custom Audience, or Google Customer Match), or lists past sync runs and available action plugins. Requires "dashboards.write".',
      inputSchema: toolInputSchema({
        segment_id: z.string().min(1).describe('Segment id from list_segments.'),
        action: z.enum(['sync', 'list_runs']).describe('"sync" to push members to install_id, or "list_runs" to inspect history and available sink plugins.'),
        install_id: z.string().optional().describe('Required for action "sync": active action plugin install id.'),
        environment: z.string().optional().describe('Optional environment name or id whose members to sync (OAuth only).'),
      }),
      annotations: EXTERNAL_WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'sync_segment_to_crm', async (args: any) =>
      run<{ segment_id: string; action: 'sync' | 'list_runs'; install_id?: string; environment?: string }>('dashboards.write', args, async (a) => {
        if (a.action === 'list_runs') {
          const [runs, actionInstalls] = await Promise.all([
            listCrmSyncRunsForSegment(auth.organizationId, auth.projectId, a.segment_id),
            listActionPluginInstallsForProject(auth.organizationId, auth.projectId),
          ]);
          return textResult({
            runs,
            available_action_plugins: actionInstalls.map((i) => ({
              install_id: i.id,
              plugin_id: i.plugin_id,
              version: i.version,
              status: i.status,
              sink_external_ref: i.sink_external_ref ?? null,
            })),
          });
        }
        if (!a.install_id?.trim()) return errorResult('install_id is required for action "sync".');
        const kms = resolveKmsBestEffort();
        if (!kms) return errorResult('Vault KMS is not configured on this deployment, so sink credentials cannot be decrypted.');
        const env = await resolveTargetEnvironment(auth, a.environment);
        if ('error' in env) return env.error;
        const sinkRun = await syncSegmentToCrm({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          segmentId: a.segment_id,
          installId: a.install_id.trim(),
          triggeredByUserId: actorId(auth),
          environmentId: env.environmentId,
          kms,
        });
        return textResult({ run: sinkRun });
      }),
    ),
  );

  server.registerTool(
    'manage_win_rule',
    {
      title: 'Create, update, pause/resume, or delete a win rule',
      description:
        'Full CRUD over celebration/milestone win rules: create a rule on an event schema with filter clauses, update its name/filters/win_type/active flag, or delete it. Requires "dashboards.write".',
      inputSchema: toolInputSchema({
        action: z.enum(['create', 'update', 'delete']).describe('Operation: create, update, or delete.'),
        win_rule_id: z.string().optional().describe('Win rule id from list_win_rules (required for update and delete).'),
        name: z.string().optional().describe('Human-readable win rule name (required for create).'),
        schema_name: z.string().optional().describe('Event schema name watched by this rule (required for create).'),
        filters: z.array(z.unknown()).optional().describe('Array of { field, operator ("="|"!="|">"|">="|"<"|"<="), value }.'),
        win_type: z.string().optional().describe('Win catalog tag: generic, reactivation, trial_conversion, or good_review.'),
        active: z.boolean().optional().describe('For update: enable (true) or disable (false) firing.'),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'manage_win_rule', async (args: any) =>
      run<any>('dashboards.write', args, async (a) => {
        const parseFilters = (raw: unknown): WinRuleFilter[] | undefined => {
          if (raw === undefined) return undefined;
          if (!Array.isArray(raw)) throw new InvalidWinRuleError(['filters must be an array']);
          return raw.map((f: any) => {
            if (!f || typeof f.field !== 'string' || typeof f.operator !== 'string' || typeof f.value !== 'string' || !isWinRuleFilterOperator(f.operator)) {
              throw new InvalidWinRuleError(['Each filter must have { field, operator, value } with operator in =,!=,>,>=,<,<=']);
            }
            return { field: f.field, operator: f.operator, value: f.value };
          });
        };
        if (a.win_type !== undefined && !isWinType(a.win_type)) {
          return errorResult('win_type must be one of: generic, reactivation, trial_conversion, good_review.');
        }

        if (a.action === 'create') {
          if (!a.name?.trim() || !a.schema_name?.trim()) return errorResult('name and schema_name are required for create.');
          const rule = await createWinRule({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            name: a.name,
            schemaName: a.schema_name,
            filters: parseFilters(a.filters) ?? [],
            ...(a.win_type !== undefined ? { winType: a.win_type } : {}),
            createdByUserId: actorId(auth),
          });
          return textResult({ win_rule: rule });
        }

        if (!a.win_rule_id?.trim()) return errorResult(`win_rule_id is required for action "${a.action}".`);
        if (a.action === 'delete') {
          await deleteWinRule(auth.organizationId, auth.projectId, a.win_rule_id.trim(), actorId(auth));
          return textResult({ deleted: a.win_rule_id.trim() });
        }

        const rule = await updateWinRule({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          winRuleId: a.win_rule_id.trim(),
          ...(a.name !== undefined ? { name: a.name } : {}),
          ...(a.filters !== undefined ? { filters: parseFilters(a.filters) } : {}),
          ...(a.win_type !== undefined ? { winType: a.win_type } : {}),
          ...(typeof a.active === 'boolean' ? { active: a.active } : {}),
          updatedByUserId: actorId(auth),
        });
        return textResult({ win_rule: rule });
      }),
    ),
  );

  server.registerTool(
    'list_win_events',
    {
      title: 'List fired win events',
      description: 'Lists recent fired win events (optionally filtered since an ISO timestamp), showing which rule fired, win_type, customer client_id, and payload. Read-only (`mcp.read`).',
      inputSchema: toolInputSchema({
        since: z.string().optional().describe('Optional ISO-8601 timestamp to list wins fired since.'),
        limit: z.number().int().positive().max(200).optional().describe('Maximum win events to return (default 50).'),
        environment: z.string().optional().describe('Optional environment name or id (OAuth only).'),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'list_win_events', async (args: any) => {
      const a = (args ?? {}) as { since?: string; limit?: number; environment?: string };
      const env = await resolveTargetEnvironment(auth, a.environment);
      if ('error' in env) return env.error;
      const limit = a.limit ?? 50;
      const events = a.since?.trim()
        ? await listWinEventsSince(auth.organizationId, auth.projectId, a.since.trim(), limit, env.environmentId)
        : await listRecentWinEventsForProject(auth.organizationId, auth.projectId, limit, env.environmentId);
      return textResult({ environment: env.environmentName, win_events: events });
    }),
  );

  server.registerTool(
    'get_experiment_results',
    {
      title: 'Get A/B test experiment results',
      description: 'Computes conversion rates and statistical significance across variants for A/B experiments ingested via experiment_exposure events. Read-only (`mcp.read`).',
      inputSchema: toolInputSchema({}),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'get_experiment_results', async () =>
      textResult(await getExperimentResultsForProject(auth.organizationId, auth.projectId)),
    ),
  );

  server.registerTool(
    'get_growth_intelligence',
    {
      title: 'Query domain-specific Growth Intelligence reports',
      description:
        'Runs any vertical intelligence report in GrowthOS: "billing_recovery", "churn_reasons", "trial_pipeline", "feedback_nps", "support_leaderboard", "sales_demo_funnel", "signup_quality", "firmographics", "landing_page_results", "rep_collections", "customer_coverage", or "record_feed". Read-only (`mcp.read`).',
      inputSchema: toolInputSchema({
        report: z
          .enum([
            'billing_recovery',
            'churn_reasons',
            'trial_pipeline',
            'feedback_nps',
            'support_leaderboard',
            'sales_demo_funnel',
            'signup_quality',
            'firmographics',
            'landing_page_results',
            'rep_collections',
            'customer_coverage',
            'record_feed',
          ])
          .describe('Which vertical intelligence report to compute.'),
        dimension: z
          .string()
          .optional()
          .describe('Optional breakdown dimension for churn_reasons, feedback_nps (plan_interval|channel_id|cohort_month), signup_quality (channel_id|cohort_month), or firmographics (industry|employee_count_range|region).'),
        since: z.string().optional().describe('Start date YYYY-MM-DD for landing_page_results (default 30 days ago UTC).'),
        schema_names: z.array(z.string()).optional().describe('For record_feed: schema names to list recent landed records for.'),
        record_kind: z.enum(['event', 'entity', 'measure']).optional().describe('For record_feed: record kind ("event", "entity", or "measure", default "event").'),
        limit: z.number().int().positive().max(200).optional().describe('Optional record limit.'),
        environment: z.string().optional().describe('Optional environment name or id (OAuth only).'),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'get_growth_intelligence', async (args: any) => {
      const a = args as {
        report: string;
        dimension?: string;
        since?: string;
        schema_names?: string[];
        record_kind?: 'event' | 'entity' | 'measure';
        limit?: number;
        environment?: string;
      };
      const env = await resolveTargetEnvironment(auth, a.environment);
      if ('error' in env) return env.error;
      const orgId = auth.organizationId;
      const projectId = auth.projectId;

      switch (a.report) {
        case 'billing_recovery': {
          const [recovery, billingEvents, dunning, churned] = await Promise.all([
            getBillingRecoveryForProject(orgId, projectId, { ...(a.limit ? { limit: a.limit } : {}) }),
            listRecentBillingEventsForProject(orgId, projectId, a.limit ?? 30),
            listRecentDunningSubscriptionsForProject(orgId, projectId, a.limit ?? 30),
            listRecentChurnedSubscriptionsForProject(orgId, projectId, a.limit ?? 30),
          ]);
          return textResult({ recovery, recent_billing_events: billingEvents, dunning_subscriptions: dunning, churned_subscriptions: churned });
        }
        case 'churn_reasons': {
          const [breakdown, themes, dim] = await Promise.all([
            getCancellationReasonCodeBreakdownForProject(orgId, projectId),
            getCancellationReasonThemeDigestForProject(orgId, projectId),
            a.dimension
              ? getCancellationReasonDimensionBreakdownForProject(orgId, projectId, a.dimension as CancellationReasonBreakdownDimension)
              : Promise.resolve(null),
          ]);
          return textResult({ breakdown, themes, ...(dim ? { dimension_breakdown: dim } : {}) });
        }
        case 'trial_pipeline':
          return textResult(await getTrialPipelineSummary({ organizationId: orgId, projectId, environmentId: env.environmentId }));
        case 'feedback_nps': {
          const [overview, themes, dim] = await Promise.all([
            getNpsOverviewForProject(orgId, projectId),
            getFeedbackThemeDigestForProject(orgId, projectId),
            a.dimension ? getNpsDimensionBreakdownForProject(orgId, projectId, a.dimension as NpsBreakdownDimension) : Promise.resolve(null),
          ]);
          return textResult({ nps_overview: overview, themes, ...(dim ? { dimension_breakdown: dim } : {}) });
        }
        case 'support_leaderboard':
          return textResult(await getSupportLeaderboardForProject(orgId, projectId));
        case 'sales_demo_funnel':
          return textResult(await getDemoFunnelForProject(orgId, projectId));
        case 'signup_quality': {
          const [overview, adjusted, activeAlerts, dim] = await Promise.all([
            getSignupQualityScoreOverviewForProject(orgId, projectId),
            getSignupQualityScoreAdjustedMetricsForProject(orgId, projectId),
            listActiveQualityMixAlertsForProject(orgId, projectId),
            a.dimension
              ? getSignupQualityScoreDimensionBreakdownForProject(orgId, projectId, a.dimension as SignupQualityScoreBreakdownDimension)
              : Promise.resolve(null),
          ]);
          return textResult({ overview, adjusted_metrics: adjusted, active_mix_alerts: activeAlerts, ...(dim ? { dimension_breakdown: dim } : {}) });
        }
        case 'firmographics': {
          const [industry, activeAlerts, dim] = await Promise.all([
            getFirmographicIndustryBreakdownForProject(orgId, projectId),
            listActiveFirmographicCompositionAlertsForProject(orgId, projectId),
            a.dimension
              ? getFirmographicCompositionDimensionBreakdownForProject(orgId, projectId, a.dimension as FirmographicBreakdownDimension)
              : Promise.resolve(null),
          ]);
          return textResult({ industry_breakdown: industry, active_composition_alerts: activeAlerts, ...(dim ? { dimension_breakdown: dim } : {}) });
        }
        case 'landing_page_results': {
          const since = a.since?.trim() || new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10);
          return textResult(await getLandingPageResults({ organizationId: orgId, projectId, environmentId: env.environmentId, since }));
        }
        case 'rep_collections': {
          const [entries, signals] = await Promise.all([
            listRepCollectionEntriesForProject(orgId, projectId),
            listBillingCollectionSignalsForProject(orgId, projectId),
          ]);
          return textResult({ entries, unconfirmed_billing_signals: signals });
        }
        case 'customer_coverage': {
          const schemas = await listSchemaDefinitionsForProject(orgId, projectId);
          const customerSchemas = schemas.filter((s) => s.kind === 'entity' && s.status === 'active').map((s) => s.name);
          return textResult(
            await getCustomerEntityCoverage({
              organizationId: orgId,
              projectId,
              environmentId: env.environmentId,
              customerEntitySchemas: customerSchemas,
            }),
          );
        }
        case 'record_feed': {
          const kind = a.record_kind ?? 'event';
          const schemas = a.schema_names?.length
            ? a.schema_names
            : (await listSchemaDefinitionsForProject(orgId, projectId)).filter((s) => s.kind === kind && s.status === 'active').map((s) => s.name).slice(0, 10);
          if (schemas.length === 0) return textResult({ records: [] });
          const records = await listRecentRecordsForSchemas({
            organizationId: orgId,
            projectId,
            kind,
            schemaNames: schemas,
            limit: a.limit ?? 30,
            environmentId: env.environmentId,
          });
          return textResult({ environment: env.environmentName, records });
        }
        default:
          return errorResult(`Unknown report "${a.report}".`);
      }
    }),
  );

  server.registerTool(
    'manage_rep_collection',
    {
      title: 'Create, update or delete a sales rep collection entry',
      description:
        'Logs a manual expansion/win-back collection (or confirms a billing signal via source_raw_record_id), reassigns/updates an entry, or deletes one. Requires "dashboards.write".',
      inputSchema: toolInputSchema({
        action: z.enum(['create', 'update', 'delete']).describe('Operation: create, update, or delete.'),
        entry_id: z.string().optional().describe('Rep collection entry id (required for update and delete).'),
        org_person_id: z.string().nullable().optional().describe('Attributed org person id (from list_org_people), or null for unattributed.'),
        company: z.string().optional().describe('Account/company name (required for create).'),
        collection_type: z.string().optional().describe('Collection type, e.g. upgrade, expansion, win_back, annual_prepay (required for create).'),
        amount: z.number().optional().describe('Collected amount (required for create; optional for update).'),
        occurred_at: z.string().optional().describe('ISO timestamp when collection occurred (required for create; defaults to now if omitted).'),
        plan_from: z.string().nullable().optional().describe('Previous plan name (optional).'),
        plan_to: z.string().nullable().optional().describe('New plan name (optional).'),
        note: z.string().nullable().optional().describe('Optional note.'),
        source_raw_record_id: z.string().nullable().optional().describe('Optional raw billing record id being confirmed idempotently.'),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'manage_rep_collection', async (args: any) =>
      run<any>('dashboards.write', args, async (a) => {
        if (a.action === 'create') {
          if (!a.company?.trim() || !a.collection_type?.trim() || typeof a.amount !== 'number') {
            return errorResult('company, collection_type, and numeric amount are required for create.');
          }
          const entry = await createRepCollectionEntry({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            orgPersonId: a.org_person_id ?? null,
            company: a.company,
            collectionType: a.collection_type,
            planFrom: a.plan_from ?? null,
            planTo: a.plan_to ?? null,
            amount: a.amount,
            occurredAt: a.occurred_at?.trim() || new Date().toISOString(),
            note: a.note ?? null,
            sourceRawRecordId: a.source_raw_record_id ?? null,
            createdByUserId: actorId(auth),
          });
          return textResult({ entry });
        }
        if (!a.entry_id?.trim()) return errorResult(`entry_id is required for action "${a.action}".`);
        if (a.action === 'delete') {
          await deleteRepCollectionEntry(auth.organizationId, auth.projectId, a.entry_id.trim(), actorId(auth));
          return textResult({ deleted: a.entry_id.trim() });
        }
        const entry = await updateRepCollectionEntry({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          entryId: a.entry_id.trim(),
          ...(a.org_person_id !== undefined ? { orgPersonId: a.org_person_id } : {}),
          ...(a.amount !== undefined ? { amount: a.amount } : {}),
          actorUserId: actorId(auth),
        });
        return textResult({ entry });
      }),
    ),
  );

  server.registerTool(
    'check_tracking_alerts',
    {
      title: 'Run live tracking-silence alert checks across event schemas',
      description: 'Evaluates every active event schema in this project for tracking silence (>24h without accepted events) and fires or resolves alerts immediately. Requires "schema.write".',
      inputSchema: toolInputSchema({}),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'check_tracking_alerts', async (args: any) =>
      run('schema.write', args, async () =>
        textResult(await checkTrackingAlertsForProject({ organizationId: auth.organizationId, projectId: auth.projectId, triggeredByUserId: actorId(auth) })),
      ),
    ),
  );

  server.registerTool(
    'check_mix_and_composition_alerts',
    {
      title: 'Run signup quality-mix and firmographic composition shift checks',
      description: 'Checks trailing signup quality mix shifts by acquisition channel and/or customer firmographic industry composition shifts. Requires "ingest.write".',
      inputSchema: toolInputSchema({
        check_quality_mix: z.boolean().optional().describe('Check signup quality mix alerts across channels (default true).'),
        check_firmographic_composition: z.boolean().optional().describe('Check firmographic industry composition alerts (default true).'),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'check_mix_and_composition_alerts', async (args: any) =>
      run<{ check_quality_mix?: boolean; check_firmographic_composition?: boolean }>('ingest.write', args, async (a) => {
        const runQuality = a.check_quality_mix !== false;
        const runFirmo = a.check_firmographic_composition !== false;
        const [qualityMix, firmographic] = await Promise.all([
          runQuality
            ? checkQualityMixAlertsForProject({ organizationId: auth.organizationId, projectId: auth.projectId, triggeredByUserId: actorId(auth) })
            : Promise.resolve(null),
          runFirmo
            ? checkFirmographicCompositionAlertsForProject({ organizationId: auth.organizationId, projectId: auth.projectId, triggeredByUserId: actorId(auth) })
            : Promise.resolve(null),
        ]);
        return textResult({ quality_mix: qualityMix, firmographic_composition: firmographic });
      }),
    ),
  );
}
