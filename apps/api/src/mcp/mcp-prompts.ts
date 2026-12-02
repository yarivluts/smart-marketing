/* eslint-disable @typescript-eslint/no-explicit-any -- matches mcp-tools.ts toolInputSchema callback pattern to avoid Zod/MCP SDK deep type instantiation. */
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { McpAuthContext } from './mcp-auth.guard';
import { recordMcpAudit } from './mcp-helpers';
import { toolInputSchema } from './mcp-tools';

/**
 * Curated workflow MCP Prompts giving AI clients (Claude, Cursor, VS Code Copilot, etc.) ready-to-run,
 * tool-grounded playbooks for common GrowthOS workflows. Every prompt fetch is audited via `recordMcpAudit`
 * and every prompt argument uses Zod `.describe(...)` so clients render rich form fields.
 */

export const MCP_PROMPT_NAMES = [
  'weekly_executive_brief',
  'diagnose_metric_drop',
  'create_ad_campaign_from_url',
  'review_pending_approvals',
  'audit_and_fix_tracking',
  'optimize_live_campaigns',
  'setup_new_project',
] as const;

export function registerMcpPrompts(server: McpServer, auth: McpAuthContext): void {
  const auditedPrompt = async (name: string, summary: string, text: string) => {
    await recordMcpAudit(auth, {
      action: 'mcp.prompt_get',
      targetType: 'mcp_prompt',
      targetId: name,
      summary,
    });
    return {
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text,
          },
        },
      ],
    };
  };

  server.registerPrompt(
    'weekly_executive_brief',
    {
      title: 'Weekly Executive Growth Brief',
      description: 'Generates a structured weekly KPI, goal pace, campaign ROI, and pending-decisions briefing for the current project.',
      argsSchema: toolInputSchema({
        locale: z.string().optional().describe('Output language for the briefing (e.g. "en" or "he").'),
        focus_area: z.string().optional().describe('Optional focus area such as "acquisition", "retention", "ad_studio", or "billing".'),
      }),
    },
    async (args: any) => {
      const a = (args ?? {}) as { locale?: string; focus_area?: string };
      const langNote = a.locale ? `Write the final briefing in locale "${a.locale}".` : 'Write the final briefing in clear English.';
      const focusNote = a.focus_area ? `Pay extra attention to "${a.focus_area}".` : '';
      return auditedPrompt(
        'weekly_executive_brief',
        'Generated weekly executive brief prompt',
        [
          `Prepare a weekly executive growth brief for GrowthOS project "${auth.projectId}". ${langNote} ${focusNote}`.trim(),
          '',
          'Steps to execute:',
          '1. Call `whoami` and `get_project_overview` to inspect project setup, funnel, goals, and enabled capabilities.',
          '2. Call `get_executive_digest` and `get_campaign_ops_overview` (30d) for KPI pace, wins, insights, and payback.',
          '3. Call `get_pending_approvals` and `get_growth_pilot` (if `ai.use` is permitted) to surface items awaiting sign-off.',
          '4. Present: (a) Top wins & goal pace, (b) Risks / tracking or catalog warnings, (c) Paid campaign performance, and (d) Clear decisions requested this week.',
        ].join('\n'),
      );
    },
  );

  server.registerPrompt(
    'diagnose_metric_drop',
    {
      title: 'Diagnose Metric Drop or Anomaly',
      description: 'Investigates why a metric moved by comparing periods, decomposing across dimensions, and checking tracking health.',
      argsSchema: toolInputSchema({
        metric_name: z.string().describe('Registered metric name to diagnose (e.g. "mrr", "trial_signups", "roas").'),
        period: z.string().optional().describe('Comparison window (e.g. "7d", "30d", "90d"; default "7d").'),
      }),
    },
    async (args: any) => {
      const a = (args ?? {}) as { metric_name?: string; period?: string };
      const metricName = a.metric_name ?? 'mrr';
      return auditedPrompt(
        'diagnose_metric_drop',
        `Generated diagnose_metric_drop prompt for ${metricName}`,
        [
          `Diagnose recent movement in metric "${metricName}" over window "${a.period ?? '7d'}" in project "${auth.projectId}".`,
          '',
          'Steps to execute:',
          `1. Call \`describe_metric\` for "${metricName}", then run \`compare_periods\` and \`decompose\` to identify which segments, channels, or cohorts drove the change.`,
          '2. Call `diagnose_tracking_end_to_end` and `check_tracking_alerts` to rule out silent schemas, quarantine spikes, or pipeline lag.',
          '3. Check `check_mix_and_composition_alerts` and `query_funnel` to see whether lead quality or conversion step drop-off changed.',
          '4. Summarize root cause with evidence and recommend concrete Growth Pilot / Campaign Automation / schema fixes.',
        ].join('\n'),
      );
    },
  );

  server.registerPrompt(
    'create_ad_campaign_from_url',
    {
      title: 'Create End-to-End Ad Campaign from Website URL',
      description: 'Guides an AI agent through analyzing a site URL, updating Brand Kit, producing video/images/search ads, and generating a client review link.',
      argsSchema: toolInputSchema({
        site_url: z.string().describe('Public http/https product or landing page URL to build ads from.'),
        language: z.string().optional().describe('Target ad copy & narration language (e.g. "en" or "he").'),
        goal: z.string().optional().describe('Primary conversion objective or special angle to emphasize.'),
      }),
    },
    async (args: any) => {
      const a = (args ?? {}) as { site_url?: string; language?: string; goal?: string };
      const siteUrl = a.site_url ?? '';
      return auditedPrompt(
        'create_ad_campaign_from_url',
        `Generated create_ad_campaign_from_url prompt for ${siteUrl}`,
        [
          `Build a complete multi-format ad campaign from "${siteUrl}" for GrowthOS project "${auth.projectId}".`,
          a.language ? `Target language: "${a.language}".` : '',
          a.goal ? `Campaign angle / objective: "${a.goal}".` : '',
          '',
          'Steps to execute:',
          '1. Call `update_brand_kit` with `fill_from_site_url` to ensure brand colors, slogan, and logo are populated.',
          '2. Call `create_ad_brief_from_site` (with `start_autopilot: true`) and then poll `advance_ad_autopilot` until creatives reach ready/review status.',
          '3. If inside-product visuals help, call `scan_ad_site_pages` (respecting saved demo access if configured) and visually inspect captures with `get_ad_site_page_screenshot`, or upload real mobile/gameplay MP4 clips via `upload_ad_site_page_clip` and refine selection/narration with `update_ad_site_pages`.',
          '4. If `language` is Hebrew ("he"), run `vocalize_ad_script` so TTS pronunciation carries nikud. When tweaking voiceover copy, nikud, or voice (`set_ad_voice`), pass `preserve_visual_clips: true` to keep ready silent scene clips valid, then call `assemble_ad_video` to synthesize whole-ad unified single-call TTS narration.',
          '5. Call `create_ad_share_link` (with `allow_feedback: true`; `locale` auto-detects from the brief) and return the redesigned client review share URL + creative summary (never auto-publish without user sign-off).',
        ]
          .filter(Boolean)
          .join('\n'),
      );
    },
  );

  server.registerPrompt(
    'review_pending_approvals',
    {
      title: 'Review & Triage All Pending Approvals',
      description: 'Pulls every pending decision across Automation Actions, Growth Pilot proposals, Client Feedback, and Resource Requests for interactive sign-off.',
      argsSchema: toolInputSchema({
        domain: z.string().optional().describe('Optional filter: "all", "automation", "growth_pilot", "ad_studio", "resources", or "ingest".'),
      }),
    },
    async (args: any) => {
      const a = (args ?? {}) as { domain?: string };
      return auditedPrompt(
        'review_pending_approvals',
        'Generated review_pending_approvals prompt',
        [
          `Review pending approvals for project "${auth.projectId}" (focus: ${a.domain ?? 'all'}).`,
          '',
          'Steps to execute:',
          '1. Call `get_pending_approvals` and `get_automation_kill_switch` (if permitted).',
          '2. Summarize every pending item cleanly with its id, risk/guardrail check result, budget or creative impact, and recommended decision.',
          '3. Ask the human to confirm each mutating decision before calling `approve_action` / `reject_action` / `execute_action`, `decide_growth_pilot_proposal`, `manage_ad_client_feedback`, or `manage_org_resource_library`.',
        ].join('\n'),
      );
    },
  );

  server.registerPrompt(
    'audit_and_fix_tracking',
    {
      title: 'Audit & Fix Tracking, Schemas & Pipeline',
      description: 'Runs an end-to-end diagnostic across SDK events, webhook deliveries, field mappings, quarantine, and warehouse marts.',
      argsSchema: toolInputSchema({
        environment: z.string().optional().describe('Target environment ("dev", "staging", or "prod"; default "prod").'),
      }),
    },
    async (args: any) => {
      const a = (args ?? {}) as { environment?: string };
      return auditedPrompt(
        'audit_and_fix_tracking',
        'Generated audit_and_fix_tracking prompt',
        [
          `Audit tracking and data pipeline health in project "${auth.projectId}"${a.environment ? ` (environment "${a.environment}")` : ''}.`,
          '',
          'Steps to execute:',
          '1. Call `diagnose_tracking_end_to_end`, `audit_installation_gaps`, and `list_schemas`.',
          '2. If `ingest.write` is available: inspect `list_hook_deliveries`, `list_field_mappings`, `list_quarantined_records`, `get_pipeline_status`, and `list_orchestration_runs`.',
          '3. Suggest fixes with exact MCP tool calls (`register_schema`, `manage_field_mapping`, `resolve_quarantined_record`, `recover_pipeline_messages`, `trigger_orchestration_run`, `sync_schema_marts`). Confirm before mutating production data.',
        ].join('\n'),
      );
    },
  );

  server.registerPrompt(
    'optimize_live_campaigns',
    {
      title: 'Optimize Live Paid Campaigns with Guardrails',
      description: 'Analyzes spend, payback, quality mix, and active targets, then proposes safe guardrail-checked optimizations.',
      argsSchema: toolInputSchema({
        platform: z.string().optional().describe('Optional ad platform filter ("meta_ads", "google_ads", or "all").'),
        objective: z.string().optional().describe('Primary optimization goal (e.g. "improve payback", "cut wasted spend", "scale winners").'),
      }),
    },
    async (args: any) => {
      const a = (args ?? {}) as { platform?: string; objective?: string };
      return auditedPrompt(
        'optimize_live_campaigns',
        'Generated optimize_live_campaigns prompt',
        [
          `Analyze and propose safe optimizations for live campaigns in project "${auth.projectId}".`,
          a.platform ? `Platform focus: "${a.platform}".` : '',
          a.objective ? `Primary objective: "${a.objective}".` : '',
          '',
          'Steps to execute:',
          '1. Call `get_campaign_ops_overview`, `list_automation_targets`, `get_automation_guardrails`, and `get_growth_pilot_performance` (if permitted).',
          '2. Check `check_mix_and_composition_alerts` and `get_growth_intelligence` to avoid scaling low-quality lead segments.',
          '3. Draft conservative, guardrail-compliant changes using `propose_action` or `propose_campaign_change` (or `request_growth_pilot_target`) and present the dry-run diff for explicit human approval before executing.',
        ]
          .filter(Boolean)
          .join('\n'),
      );
    },
  );

  server.registerPrompt(
    'setup_new_project',
    {
      title: 'Interactive Project Setup & Onboarding',
      description: 'Guides an agent through setting up a new GrowthOS project: metadata, Brand Kit, metric pack, schemas, funnel, first goal, and board.',
      argsSchema: toolInputSchema({
        vertical: z.string().optional().describe('Business vertical (e.g. "saas_marketing", "ecommerce", "edtech", "engagement").'),
        site_url: z.string().optional().describe('Optional website URL to infer brand kit and starter creative context.'),
      }),
    },
    async (args: any) => {
      const a = (args ?? {}) as { vertical?: string; site_url?: string };
      return auditedPrompt(
        'setup_new_project',
        'Generated setup_new_project prompt',
        [
          `Set up GrowthOS project "${auth.projectId}" end to end.`,
          a.vertical ? `Target vertical: "${a.vertical}".` : '',
          a.site_url ? `Product site URL: "${a.site_url}".` : '',
          '',
          'Steps to execute:',
          '1. Call `whoami` and `get_project_settings` to check current configuration and permissions.',
          '2. If permitted (`project.manage`), inspect `get_onboarding_state` and select an appropriate starter metric pack via `update_onboarding` (or install built-in packs via `manage_plugin` with `plugin.install`).',
          '3. Ensure `update_brand_kit` / `update_project_settings` are populated, verify schemas (`list_schemas`) & funnel (`set_funnel` with `dry_run: true` preview first), and create an initial goal (`create_goal`) and board (`create_board`).',
          '4. Verify tracking end-to-end with `diagnose_tracking_end_to_end`.',
        ]
          .filter(Boolean)
          .join('\n'),
      );
    },
  );
}
