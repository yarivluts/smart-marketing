/* eslint-disable @typescript-eslint/no-explicit-any -- matches mcp-tools.ts toolInputSchema callback pattern. */
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  AdStudioAutomationStoppedError,
  AdStudioExportInvalidError,
  AdStudioExportUnavailableError,
  AdStudioQuotaExceededError,
  decideGrowthProposal,
  getCurrentGrowthPilot,
  getGrowthProjectThresholds,
  getGrowthProposal,
  GrowthChangeRequestEmptyError,
  GrowthPilotNotFoundError,
  GrowthPilotSiteInvalidError,
  GrowthProposalNeedsPlatformError,
  GrowthProposalNotFoundError,
  GrowthProposalNotPendingError,
  GrowthSuggestionThresholdsInvalidError,
  GrowthTargetChangeNotAllowedError,
  GrowthTargetNotLiveError,
  listGrowthActivity,
  listGrowthLandingPages,
  listGrowthProposals,
  listGrowthTargets,
  MetaAdsApiError,
  ProjectNotFoundError,
  setGrowthPilotPaused,
  setGrowthProjectThresholds,
  startGrowthPilot,
} from '@growthos/firebase-orm-models';
import {
  advanceCurrentGrowthPilot,
  AdStudioProviderError,
  approveGrowthActivation,
  approveGrowthLiveAudience,
  approveGrowthPublish,
  changeGrowthBudget,
  changeGrowthTarget,
  growthPlatformFailureCode,
  GrowthPilotNotReadyError,
  GrowthPublishInvalidError,
  GrowthTargetRequestInvalidError,
  GrowthVideoUnavailableError,
  loadGrowthPerformance,
  requestGrowthTarget,
  requestGrowthTargetVideo,
  resolveAdStudioAutopilotDeps,
  resolveAdStudioImageDeps,
  resolveAdStudioLlm,
  resolveAdStudioVideoDeps,
  reviseGrowthProposal,
} from '@growthos/ad-studio';
import { isGrowthChangeArea, metaAdsManagerUrl } from '@growthos/shared';
import { mcpCallerHasPermission } from './mcp-act-authorization';
import type { McpAuthContext } from './mcp-auth.guard';
import {
  actorId,
  EXTERNAL_WRITE_ANNOTATIONS,
  IDEMPOTENT_WRITE_ANNOTATIONS,
  insufficientPermissionMessage,
  projectWebUrl,
  READ_ONLY_ANNOTATIONS,
  runPermissionGatedTool,
  webAppBaseUrl,
  WRITE_ANNOTATIONS,
} from './mcp-helpers';
import { auditedToolHandler, errorResult, textResult, toolInputSchema } from './mcp-tools';

/**
 * Autonomous Growth Pilot tools over MCP: start on a site, advance discovery and creative build
 * loops, inspect/pause/resume the pilot, request custom growth targets, review/revise/approve/reject
 * proposals (with `automation.execute` elevation whenever approving live Meta actions), adjust live
 * Meta campaign budgets, read 7/30/90d Meta performance, and configure Growth Pilot thresholds.
 */

function describeGrowthPilotError(error: unknown): string {
  if (error instanceof ProjectNotFoundError || error instanceof GrowthPilotNotFoundError || error instanceof GrowthProposalNotFoundError) {
    return 'Not found.';
  }
  if (error instanceof GrowthPilotSiteInvalidError || error instanceof GrowthChangeRequestEmptyError || error instanceof GrowthTargetRequestInvalidError) {
    return error.message;
  }
  if (error instanceof GrowthProposalNotPendingError) {
    return `Cannot act on this proposal because its current status is "${error.status}".`;
  }
  if (error instanceof GrowthTargetChangeNotAllowedError) {
    return `Cannot change "${error.area}" on this target right now.`;
  }
  if (error instanceof GrowthVideoUnavailableError || error instanceof GrowthPilotNotReadyError || error instanceof GrowthPublishInvalidError) {
    return error.message;
  }
  if (error instanceof GrowthProposalNeedsPlatformError || error instanceof AdStudioAutomationStoppedError || error instanceof GrowthTargetNotLiveError) {
    return error.message;
  }
  if (error instanceof AdStudioExportUnavailableError) {
    return `Ad platform unavailable (${error.destination}: ${error.reason}). Connect credentials with write access in project resources.`;
  }
  if (error instanceof GrowthSuggestionThresholdsInvalidError) {
    return `Invalid Growth Pilot thresholds: ${error.invalid.join(', ')}.`;
  }
  if (error instanceof AdStudioQuotaExceededError) {
    const what = error.limitKind === 'text' ? 'AI text calls' : error.limitKind === 'video' ? 'seconds of video' : 'images';
    return `Daily Ad Studio limit for ${what} reached (${error.used} of ${error.limit}).`;
  }
  if (error instanceof AdStudioProviderError) {
    return `AI provider failed (${error.code}): ${error.message}`;
  }
  if (error instanceof MetaAdsApiError || error instanceof AdStudioExportInvalidError) {
    return `Ad platform failed (${growthPlatformFailureCode(error)}): ${error.message}`;
  }
  throw error;
}

export async function loadGrowthPilotSnapshot(organizationId: string, projectId: string, activityLimit = 30) {
  const pilot = await getCurrentGrowthPilot(organizationId, projectId);
  if (!pilot) return { pilot: null };
  const [targets, proposals, activity, landingPages] = await Promise.all([
    listGrowthTargets(organizationId, projectId, pilot.id),
    listGrowthProposals(organizationId, projectId, pilot.id),
    listGrowthActivity(organizationId, projectId, pilot.id, activityLimit),
    listGrowthLandingPages(organizationId, projectId, pilot.id),
  ]);
  return {
    pilot: {
      id: pilot.id,
      site_url: pilot.site_url,
      status: pilot.status,
      failure_code: pilot.failure_code ?? null,
      analysis: pilot.analysis ?? null,
      pages_read: pilot.pages_read ?? [],
      created_on: pilot.created_on,
    },
    targets: targets.map((t) => ({
      id: t.id,
      kind: t.kind,
      name: t.name,
      description: t.description,
      audience: t.audience,
      status: t.status,
      origin: t.origin,
      brief_id: t.brief_id ?? null,
      ads_status: t.ads_status ?? 'none',
      ads_failure: t.ads_failure ?? null,
      landing_page_id: t.landing_page_id ?? null,
      landing_status: t.landing_status ?? 'none',
      landing_failure: t.landing_failure ?? null,
      audience_status: t.audience_status ?? 'none',
      audience_failure: t.audience_failure ?? null,
      publish_status: t.publish_status ?? 'none',
      publish_failure: t.publish_failure ?? null,
      video_status: t.video_status ?? 'none',
      video_failure: t.video_failure ?? null,
      live_ads: t.ad_export_ids?.length ?? 0,
      daily_budget: typeof t.daily_budget === 'number' ? t.daily_budget : null,
      budget_currency: t.budget_currency ?? null,
      ads_manager_url: t.meta_refs ? metaAdsManagerUrl({ adAccountId: t.meta_refs.ad_account_id, campaignId: t.meta_refs.campaign_id }) : null,
      created_on: t.created_on ?? null,
      updated_on: t.updated_on ?? t.created_on ?? null,
    })),
    proposals: proposals.map((p) => ({
      id: p.id,
      kind: p.kind,
      status: p.status,
      target_id: p.target_id ?? null,
      brief_id: p.brief_id ?? null,
      landing_page_id: p.landing_page_id ?? null,
      draft: p.draft ?? null,
      audience: p.audience ?? null,
      publish: p.publish ?? null,
      landing_content: p.landing_content ?? null,
      applies_to_live: p.applies_to_live === true,
      preview_image_ids: p.preview_image_ids ?? [],
      decided_on: p.decided_on ?? null,
      created_on: p.created_on,
    })),
    landing_pages: landingPages.map((lp) => ({
      id: lp.id,
      target_id: lp.target_id,
      slug: lp.slug,
      status: lp.status,
      language: lp.language,
      cta_url: lp.cta_url,
      published_on: lp.published_on ?? null,
    })),
    activity: activity.map((ev) => ({
      id: ev.id,
      kind: ev.kind,
      by_pilot: ev.actor === 'pilot',
      subject: ev.subject ?? null,
      count: ev.count ?? null,
      target_id: ev.target_id ?? null,
      detail: ev.detail ?? null,
      on: ev.created_on,
    })),
  };
}

export function registerMcpGrowthPilotTools(server: McpServer, auth: McpAuthContext): void {
  const run = <Args>(
    permission: Parameters<typeof mcpCallerHasPermission>[1],
    args: unknown,
    handler: (args: Args) => Promise<ReturnType<typeof textResult>>,
  ) => runPermissionGatedTool(auth, permission, args, handler, describeGrowthPilotError);

  server.registerTool(
    'get_growth_pilot',
    {
      title: 'Get Growth Pilot status, targets, proposals and landing pages',
      description:
        'Returns the current Growth Pilot for this project (or { pilot: null } if none started), including site analysis, targets, pending/decided proposals, landing pages, and activity timeline. Requires "ai.use".',
      inputSchema: toolInputSchema({
        activity_limit: z.number().int().positive().max(100).optional().describe('Maximum recent activity entries to return (default 30, max 100).'),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'get_growth_pilot', async (args: any) =>
      run<{ activity_limit?: number }>('ai.use', args, async (a) => {
        const snapshot = await loadGrowthPilotSnapshot(auth.organizationId, auth.projectId, a.activity_limit ?? 30);
        return textResult({ ...snapshot, web_url: projectWebUrl(auth, '/growth-pilot') });
      }),
    ),
  );

  server.registerTool(
    'start_growth_pilot',
    {
      title: 'Start Growth Pilot on a website',
      description:
        'Starts the autonomous Growth Pilot for a website URL (archiving any previous pilot in this project). Next call advance_growth_pilot to analyze the site and propose initial growth targets. Requires "ai.use".',
      inputSchema: toolInputSchema({
        site_url: z.string().min(1).describe('Website URL to grow (e.g. "https://example.com").'),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'start_growth_pilot', async (args: any) =>
      run<{ site_url: string }>('ai.use', args, async (a) => {
        await startGrowthPilot({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          siteUrl: a.site_url,
          actorId: actorId(auth),
        });
        const snapshot = await loadGrowthPilotSnapshot(auth.organizationId, auth.projectId);
        return textResult({
          ...snapshot,
          web_url: projectWebUrl(auth, '/growth-pilot'),
          next: 'Call advance_growth_pilot to analyze the site and propose targets.',
        });
      }),
    ),
  );

  server.registerTool(
    'advance_growth_pilot',
    {
      title: 'Advance Growth Pilot one work unit',
      description:
        'Executes the next pending step of the current Growth Pilot (site reading & target proposals, or generating landing page, audience, ad creatives, and publish proposals for approved targets). Safe to poll repeatedly. Requires "ai.use".',
      inputSchema: toolInputSchema({}),
      annotations: WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'advance_growth_pilot', async (args: any) =>
      run('ai.use', args, async () => {
        const llm = resolveAdStudioLlm();
        if (!llm) return errorResult('No AI text model is configured for this deployment.');
        const autopilot = resolveAdStudioAutopilotDeps(resolveAdStudioVideoDeps(), resolveAdStudioImageDeps());
        await advanceCurrentGrowthPilot({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          actorId: actorId(auth),
          llm,
          autopilot,
          publicWebUrl: webAppBaseUrl(),
        });
        const snapshot = await loadGrowthPilotSnapshot(auth.organizationId, auth.projectId);
        return textResult({ ...snapshot, web_url: projectWebUrl(auth, '/growth-pilot') });
      }),
    ),
  );

  server.registerTool(
    'set_growth_pilot_paused',
    {
      title: 'Pause or resume Growth Pilot',
      description: 'Pauses an active Growth Pilot or resumes a paused one without losing targets or proposals. Requires "ai.use".',
      inputSchema: toolInputSchema({
        paused: z.boolean().describe('true to pause the pilot; false to resume it.'),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'set_growth_pilot_paused', async (args: any) =>
      run<{ paused: boolean }>('ai.use', args, async (a) => {
        const current = await getCurrentGrowthPilot(auth.organizationId, auth.projectId);
        if (!current) throw new GrowthPilotNotFoundError();
        const pilot = await setGrowthPilotPaused({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          pilotId: current.id,
          paused: Boolean(a.paused),
          actorId: actorId(auth),
        });
        return textResult({ pilot_id: pilot.id, status: pilot.status });
      }),
    ),
  );

  server.registerTool(
    'request_growth_pilot_target',
    {
      title: 'Request a custom Growth Pilot target',
      description:
        'Asks AI to define a new Growth Pilot target from natural language (e.g. "accountants in Tel Aviv") and creates a pending target proposal for human review. Requires "ai.use".',
      inputSchema: toolInputSchema({
        request: z.string().min(1).describe('What product, service, or audience you want Growth Pilot to target.'),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'request_growth_pilot_target', async (args: any) =>
      run<{ request: string }>('ai.use', args, async (a) => {
        const llm = resolveAdStudioLlm();
        if (!llm) return errorResult('No AI text model is configured for this deployment.');
        const pilot = await getCurrentGrowthPilot(auth.organizationId, auth.projectId);
        if (!pilot) throw new GrowthPilotNotFoundError();
        const proposal = await requestGrowthTarget({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          actorId: actorId(auth),
          llm,
          pilotId: pilot.id,
          request: a.request,
        });
        return textResult({
          proposal: { id: proposal.id, kind: proposal.kind, status: proposal.status, draft: proposal.draft ?? null },
        });
      }),
    ),
  );

  server.registerTool(
    'update_growth_pilot_target',
    {
      title: 'Change a Growth Pilot target or request video ads for it',
      description:
        'Applies follow-up AI requests to an approved Growth Pilot target: action "change" regenerates one area ("ads", "landing", or "audience") using your instructions; action "video" starts generating video ads for that target. Requires "ai.use".',
      inputSchema: toolInputSchema({
        target_id: z.string().min(1).describe('Growth Pilot target id from get_growth_pilot.'),
        action: z.enum(['change', 'video']).describe('"change" to revise ads/landing/audience with AI, or "video" to generate a video ad for the target.'),
        area: z.enum(['ads', 'landing', 'audience']).optional().describe('Required when action is "change": which part of the target to redo.'),
        request: z.string().optional().describe('Required when action is "change": natural-language instruction for what to change.'),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'update_growth_pilot_target', async (args: any) =>
      run<{ target_id: string; action: 'change' | 'video'; area?: string; request?: string }>('ai.use', args, async (a) => {
        const llm = resolveAdStudioLlm();
        if (!llm) return errorResult('No AI text model is configured for this deployment.');
        const ctx = { organizationId: auth.organizationId, projectId: auth.projectId, actorId: actorId(auth), llm, targetId: a.target_id };
        if (a.action === 'change') {
          if (!a.area || !isGrowthChangeArea(a.area)) {
            return errorResult('area must be one of: ads, landing, audience.');
          }
          await changeGrowthTarget({ ...ctx, area: a.area, request: a.request ?? '' });
        } else {
          await requestGrowthTargetVideo({
            ...ctx,
            autopilot: resolveAdStudioAutopilotDeps(resolveAdStudioVideoDeps(), resolveAdStudioImageDeps()),
          });
        }
        return textResult(await loadGrowthPilotSnapshot(auth.organizationId, auth.projectId));
      }),
    ),
  );

  server.registerTool(
    'set_growth_pilot_target_budget',
    {
      title: 'Change live Meta daily budget for a Growth Pilot target',
      description:
        'Sets the daily budget of a live published Growth Pilot target directly on Meta (in the ad account currency). Spends real ad budget: requires "automation.execute" (OAuth human role only; API keys cannot call this).',
      inputSchema: toolInputSchema({
        target_id: z.string().min(1).describe('Live published Growth Pilot target id.'),
        daily_budget: z.number().positive().describe('New daily budget amount in the ad account currency.'),
      }),
      annotations: EXTERNAL_WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'set_growth_pilot_target_budget', async (args: any) =>
      run<{ target_id: string; daily_budget: number }>('automation.execute', args, async (a) => {
        const target = await changeGrowthBudget({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          actorId: actorId(auth),
          targetId: a.target_id,
          dailyBudget: a.daily_budget,
        });
        return textResult({
          target_id: target.id,
          daily_budget: target.daily_budget ?? null,
          budget_currency: target.budget_currency ?? null,
        });
      }),
    ),
  );

  server.registerTool(
    'decide_growth_pilot_proposal',
    {
      title: 'Approve, reject, or AI-revise a Growth Pilot proposal',
      description:
        'Acts on a pending Growth Pilot proposal: "approve", "reject", or "revise" (with request text). Requires "ai.use"; approving a publish, activate, or live-audience proposal acts on Meta and additionally requires "automation.execute" (OAuth human only).',
      inputSchema: toolInputSchema({
        proposal_id: z.string().min(1).describe('Growth Pilot proposal id from get_growth_pilot.'),
        action: z.enum(['approve', 'reject', 'revise']).describe('Decision or AI revision request.'),
        request: z.string().optional().describe('Required when action is "revise": what to change on the proposal.'),
        daily_budget: z.number().optional().describe('Optional daily budget override when approving a "publish" proposal.'),
      }),
      annotations: EXTERNAL_WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'decide_growth_pilot_proposal', async (args: any) =>
      run<{ proposal_id: string; action: 'approve' | 'reject' | 'revise'; request?: string; daily_budget?: number }>('ai.use', args, async (a) => {
        if (a.action === 'revise') {
          const llm = resolveAdStudioLlm();
          if (!llm) return errorResult('No AI text model is configured for this deployment.');
          const revised = await reviseGrowthProposal({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            actorId: actorId(auth),
            llm,
            proposalId: a.proposal_id,
            request: a.request ?? '',
          });
          return textResult({ proposal_id: revised.id, status: revised.status, snapshot: await loadGrowthPilotSnapshot(auth.organizationId, auth.projectId) });
        }

        const proposal = await getGrowthProposal(auth.organizationId, auth.projectId, a.proposal_id);
        const needsPlatform =
          a.action === 'approve' &&
          (proposal.kind === 'publish' || proposal.kind === 'activate' || (proposal.kind === 'audience' && proposal.applies_to_live === true));
        if (needsPlatform && !(await mcpCallerHasPermission(auth, 'automation.execute'))) {
          return errorResult(insufficientPermissionMessage(auth, 'automation.execute'));
        }

        if (a.action === 'approve' && proposal.kind === 'audience' && proposal.applies_to_live === true) {
          await approveGrowthLiveAudience({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            actorId: actorId(auth),
            proposalId: a.proposal_id,
          });
        } else if (a.action === 'approve' && (proposal.kind === 'publish' || proposal.kind === 'activate')) {
          const llm = resolveAdStudioLlm();
          if (!llm) return errorResult('No AI text model is configured for this deployment.');
          const ctx = { organizationId: auth.organizationId, projectId: auth.projectId, actorId: actorId(auth), llm, proposalId: a.proposal_id };
          if (proposal.kind === 'publish') {
            await approveGrowthPublish({ ...ctx, ...(typeof a.daily_budget === 'number' ? { dailyBudget: a.daily_budget } : {}) });
          } else {
            await approveGrowthActivation(ctx);
          }
        } else {
          await decideGrowthProposal({
            organizationId: auth.organizationId,
            projectId: auth.projectId,
            proposalId: a.proposal_id,
            decision: a.action,
            actorId: actorId(auth),
          });
        }
        return textResult(await loadGrowthPilotSnapshot(auth.organizationId, auth.projectId));
      }),
    ),
  );

  server.registerTool(
    'get_growth_pilot_performance',
    {
      title: 'Get live Growth Pilot ad performance',
      description: 'Reads Meta performance metrics (spend, impressions, clicks, conversions, CPA/ROAS by target and day) for published Growth Pilot campaigns over 7, 30, or 90 days. Requires "ai.use".',
      inputSchema: toolInputSchema({
        days: z.number().optional().describe('Lookback window in days: 7, 30 (default), or 90.'),
      }),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'get_growth_pilot_performance', async (args: any) =>
      run<{ days?: number }>('ai.use', args, async (a) => {
        const days = a.days ?? 30;
        if (days !== 7 && days !== 30 && days !== 90) {
          return errorResult('days must be one of: 7, 30, 90.');
        }
        const pilot = await getCurrentGrowthPilot(auth.organizationId, auth.projectId);
        if (!pilot) return textResult({ status: 'none' });
        return textResult(await loadGrowthPerformance({ organizationId: auth.organizationId, projectId: auth.projectId, pilotId: pilot.id, days }));
      }),
    ),
  );

  server.registerTool(
    'get_growth_pilot_settings',
    {
      title: 'Get Growth Pilot threshold settings',
      description: 'Reads the effective Growth Pilot budget/performance suggestion thresholds and project-specific overrides. Requires "project.manage" (OAuth admin role).',
      inputSchema: toolInputSchema({}),
      annotations: READ_ONLY_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'get_growth_pilot_settings', async (args: any) =>
      run('project.manage', args, async () => {
        const settings = await getGrowthProjectThresholds(auth.organizationId, auth.projectId);
        return textResult({ settings });
      }),
    ),
  );

  server.registerTool(
    'update_growth_pilot_settings',
    {
      title: 'Update Growth Pilot threshold settings',
      description: 'Updates this project\'s Growth Pilot suggestion threshold overrides, or resets them back to platform defaults when reset: true. Requires "project.manage" (OAuth admin role).',
      inputSchema: toolInputSchema({
        thresholds: z.unknown().optional().describe('Partial or full threshold override object matching GrowthSuggestionThresholds.'),
        reset: z.boolean().optional().describe('Set true to clear project overrides and revert to platform defaults.'),
      }),
      annotations: IDEMPOTENT_WRITE_ANNOTATIONS,
    },
    auditedToolHandler(auth, 'update_growth_pilot_settings', async (args: any) =>
      run<{ thresholds?: unknown; reset?: boolean }>('project.manage', args, async (a) => {
        if (a.reset !== true && a.thresholds === undefined) {
          return errorResult('Provide thresholds or set reset: true.');
        }
        const settings = await setGrowthProjectThresholds({
          organizationId: auth.organizationId,
          projectId: auth.projectId,
          thresholds: a.reset === true ? null : a.thresholds,
          actorId: actorId(auth),
        });
        return textResult({ settings });
      }),
    ),
  );
}
