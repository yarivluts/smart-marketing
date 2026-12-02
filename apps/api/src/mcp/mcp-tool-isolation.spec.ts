import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * KAN-77 AC: "MCP surface added to the isolation test suite (E1.6)". The MCP surface is a single
 * `POST /v1/mcp` route, not one `route.ts`/controller-method per resource the way
 * `route-isolation-guard.test.ts` (apps/web, KAN-26) scans — so a filesystem scan for that route
 * would only ever find one file, gated by one guard, telling you nothing about the tools dispatched
 * *inside* it. The equivalent guardrail here is a maintained inventory of every `server.registerTool`
 * call name in `mcp-tools.ts`/`mcp-act-tools.ts`, each mapped to the gate that gives it isolation:
 * every read tool is gated once, at connection time, by `McpAuthGuard`'s `mcp.read` check (which
 * resolves org/project from the credential itself, never from a tool argument — see
 * `mcp-auth.guard.ts`); every act tool additionally requires its own specific permission, checked
 * fresh per call by `mcpCallerHasPermission` (`mcp-act-authorization.ts`).
 *
 * This test fails the moment a new tool is registered in either file without a matching entry here —
 * the same "no new endpoint without a registered isolation test" rule `route-isolation-guard.test.ts`
 * enforces for apps/web, applied to MCP's tool-registry shape instead of its route-file shape. Adding
 * a tool: add it to `EXPECTED_TOOLS` below with its gate, and add an isolation-relevant scenario to
 * `mcp.controller.e2e.spec.ts` (see that file's own "cross-project isolation" describe block).
 */

type ToolGate =
  | { kind: 'connection-scope'; permission: 'mcp.read' }
  | { kind: 'per-call-permission'; permission: string }
  /** A tool whose required permission depends on what the call does — see `register_schema` (KAN-175). */
  | { kind: 'per-call-permission-varies'; writePermission: string; readOnlyPermission: 'mcp.read'; readOnlyWhen: string };

const EXPECTED_TOOLS: Record<string, ToolGate> = {
  list_metrics: { kind: 'connection-scope', permission: 'mcp.read' },
  describe_metric: { kind: 'connection-scope', permission: 'mcp.read' },
  query_metric: { kind: 'connection-scope', permission: 'mcp.read' },
  compare_periods: { kind: 'connection-scope', permission: 'mcp.read' },
  decompose: { kind: 'connection-scope', permission: 'mcp.read' },
  query_cohort: { kind: 'connection-scope', permission: 'mcp.read' },
  query_funnel: { kind: 'connection-scope', permission: 'mcp.read' },
  search_customers: { kind: 'connection-scope', permission: 'mcp.read' },
  // KAN-202 I3: reads only the caller project's schema registry and writes nothing.
  validate_records: { kind: 'connection-scope', permission: 'mcp.read' },
  list_insights: { kind: 'connection-scope', permission: 'mcp.read' },
  list_segments: { kind: 'connection-scope', permission: 'mcp.read' },
  list_win_rules: { kind: 'connection-scope', permission: 'mcp.read' },
  propose_action: { kind: 'per-call-permission', permission: 'automation.execute' },
  approve_action: { kind: 'per-call-permission', permission: 'automation.approve' },
  create_goal: { kind: 'per-call-permission', permission: 'dashboards.write' },
  create_segment: { kind: 'per-call-permission', permission: 'dashboards.write' },
  // The self-service administration surface (`mcp-admin-tools.ts`): every operation a
  // GrowthOS engineer used to have to run on a customer's behalf.
  list_warehouse_tables: { kind: 'connection-scope', permission: 'mcp.read' },
  list_schemas: { kind: 'connection-scope', permission: 'mcp.read' },
  list_hook_endpoints: { kind: 'connection-scope', permission: 'mcp.read' },
  list_metric_versions: { kind: 'connection-scope', permission: 'mcp.read' },
  list_goals: { kind: 'connection-scope', permission: 'mcp.read' },
  get_goal_progress: { kind: 'connection-scope', permission: 'mcp.read' },
  delete_goal: { kind: 'per-call-permission', permission: 'dashboards.write' },
  // Dual-gated: a dry run writes nothing and needs only `mcp.read`, so the
  // preview is reachable by someone deciding whether to ask for write access.
  register_schema: { kind: 'per-call-permission-varies', writePermission: 'schema.write', readOnlyPermission: 'mcp.read', readOnlyWhen: 'dry_run === true' },
  evolve_schema: { kind: 'per-call-permission', permission: 'schema.write' },
  // The backfill loop: registering/requesting configures the project and calls out to the integrator;
  // reading status is an ordinary read. All act on the caller key's own environment only.
  set_backfill_endpoint: { kind: 'per-call-permission', permission: 'project.configure' },
  request_backfill: { kind: 'per-call-permission', permission: 'project.configure' },
  get_backfill_status: { kind: 'connection-scope', permission: 'mcp.read' },
  list_backfills: { kind: 'connection-scope', permission: 'mcp.read' },
  // KAN-202 I2: same dry-run split as register_schema; writes only the caller's own project's registry.
  apply_schema_manifest: { kind: 'per-call-permission-varies', writePermission: 'schema.write', readOnlyPermission: 'mcp.read', readOnlyWhen: 'dry_run === true' },
  register_metric: { kind: 'per-call-permission', permission: 'metrics.write' },
  evolve_metric: { kind: 'per-call-permission', permission: 'metrics.write' },
  archive_metric: { kind: 'per-call-permission', permission: 'metrics.write' },
  set_goal_status: { kind: 'per-call-permission', permission: 'dashboards.write' },
  update_project_settings: { kind: 'per-call-permission', permission: 'project.configure' },
  archive_project: { kind: 'per-call-permission', permission: 'project.configure' },
  // KAN-199: same dry-run split as register_schema. Writes only the caller's own project's
  // funnel, validated against that project's own schema registry.
  set_funnel: { kind: 'per-call-permission-varies', writePermission: 'project.configure', readOnlyPermission: 'mcp.read', readOnlyWhen: 'dry_run === true' },
  create_hook_endpoint: { kind: 'per-call-permission', permission: 'ingest.write' },
  set_hook_signing_secret: { kind: 'per-call-permission', permission: 'ingest.write' },
  reexport_raw_records: { kind: 'per-call-permission', permission: 'ingest.write' },
  purge_project_data: { kind: 'per-call-permission', permission: 'ingest.write' },
  // KAN-197 integrator setup tools (`mcp-setup-tools.ts`): read-only, derived from the credential's
  // own project's ingest records.
  get_setup_health: { kind: 'connection-scope', permission: 'mcp.read' },
  audit_installation_gaps: { kind: 'connection-scope', permission: 'mcp.read' },
  // KAN-202 I4: read-only, the caller's own project, and only the key's own environment.
  check_installation: { kind: 'connection-scope', permission: 'mcp.read' },
  get_ingest_health: { kind: 'connection-scope', permission: 'mcp.read' },
  // The AI Ad Studio (`mcp-ad-studio-tools.ts`): the studio on `ai.use` like the web routes, its daily
  // limits on `project.configure`, and anything sent to an ad platform on `automation.execute`.
  list_ad_briefs: { kind: 'per-call-permission', permission: 'ai.use' },
  get_ad_brief: { kind: 'per-call-permission', permission: 'ai.use' },
  create_ad_brief: { kind: 'per-call-permission', permission: 'ai.use' },
  update_ad_brief: { kind: 'per-call-permission', permission: 'ai.use' },
  delete_ad_brief: { kind: 'per-call-permission', permission: 'ai.use' },
  plan_ad_brief: { kind: 'per-call-permission', permission: 'ai.use' },
  generate_ad_script: { kind: 'per-call-permission', permission: 'ai.use' },
  save_ad_script: { kind: 'per-call-permission', permission: 'ai.use' },
  rewrite_ad_scene: { kind: 'per-call-permission', permission: 'ai.use' },
  generate_ad_image_ideas: { kind: 'per-call-permission', permission: 'ai.use' },
  save_ad_image_ideas: { kind: 'per-call-permission', permission: 'ai.use' },
  render_ad_image: { kind: 'per-call-permission', permission: 'ai.use' },
  edit_ad_image: { kind: 'per-call-permission', permission: 'ai.use' },
  select_ad_image: { kind: 'per-call-permission', permission: 'ai.use' },
  list_ad_references: { kind: 'per-call-permission', permission: 'ai.use' },
  add_ad_reference: { kind: 'per-call-permission', permission: 'ai.use' },
  get_ad_reference: { kind: 'per-call-permission', permission: 'ai.use' },
  delete_ad_reference: { kind: 'per-call-permission', permission: 'ai.use' },
  get_ad_image: { kind: 'per-call-permission', permission: 'ai.use' },
  set_ad_voice: { kind: 'per-call-permission', permission: 'ai.use' },
  set_ad_narration_mode: { kind: 'per-call-permission', permission: 'ai.use' },
  set_ad_video_settings: { kind: 'per-call-permission', permission: 'ai.use' },
  research_ad_keywords: { kind: 'per-call-permission', permission: 'ai.use' },
  get_ad_audiences: { kind: 'per-call-permission', permission: 'ai.use' },
  search_ad_interests: { kind: 'per-call-permission', permission: 'ai.use' },
  estimate_ad_reach: { kind: 'per-call-permission', permission: 'ai.use' },
  get_ad_performance_breakdown: { kind: 'per-call-permission', permission: 'ai.use' },
  set_ad_targeting: { kind: 'per-call-permission', permission: 'ai.use' },
  save_ad_keywords: { kind: 'per-call-permission', permission: 'ai.use' },
  write_search_ad: { kind: 'per-call-permission', permission: 'ai.use' },
  save_search_ad: { kind: 'per-call-permission', permission: 'ai.use' },
  write_ad_copy: { kind: 'per-call-permission', permission: 'ai.use' },
  save_ad_copy: { kind: 'per-call-permission', permission: 'ai.use' },
  render_ad_video: { kind: 'per-call-permission', permission: 'ai.use' },
  render_ad_scene: { kind: 'per-call-permission', permission: 'ai.use' },
  edit_ad_scene_clip: { kind: 'per-call-permission', permission: 'ai.use' },
  edit_all_ad_scene_clips: { kind: 'per-call-permission', permission: 'ai.use' },
  get_ad_video_status: { kind: 'per-call-permission', permission: 'ai.use' },
  assemble_ad_video: { kind: 'per-call-permission', permission: 'ai.use' },
  record_product_walkthrough: { kind: 'per-call-permission', permission: 'ai.use' },
  list_product_walkthroughs: { kind: 'per-call-permission', permission: 'ai.use' },
  select_walkthrough_segments: { kind: 'per-call-permission', permission: 'ai.use' },
  start_ad_autopilot: { kind: 'per-call-permission', permission: 'ai.use' },
  advance_ad_autopilot: { kind: 'per-call-permission', permission: 'ai.use' },
  get_ad_autopilot: { kind: 'per-call-permission', permission: 'ai.use' },
  cancel_ad_autopilot: { kind: 'per-call-permission', permission: 'ai.use' },
  approve_ad_plan: { kind: 'per-call-permission', permission: 'ai.use' },
  list_ad_export_destinations: { kind: 'per-call-permission', permission: 'ai.use' },
  export_ad_video: { kind: 'per-call-permission', permission: 'automation.execute' },
  export_ad_image: { kind: 'per-call-permission', permission: 'automation.execute' },
  publish_ad: { kind: 'per-call-permission', permission: 'automation.execute' },
  get_ad_studio_usage: { kind: 'per-call-permission', permission: 'ai.use' },
  set_ad_studio_limits: { kind: 'per-call-permission', permission: 'project.configure' },
  // Expanded AI Ad Studio tools (site-to-brief, quick revise, brand kit, site-pages scroll, scene media, keywords, vocalize, gallery, share links, client feedback).
  create_ad_brief_from_site: { kind: 'per-call-permission', permission: 'ai.use' },
  enrich_ad_brief_from_site: { kind: 'per-call-permission', permission: 'ai.use' },
  quick_revise_ad_brief: { kind: 'per-call-permission', permission: 'ai.use' },
  get_brand_kit: { kind: 'per-call-permission', permission: 'ai.use' },
  update_brand_kit: { kind: 'per-call-permission', permission: 'project.configure' },
  upload_brand_logo: { kind: 'per-call-permission', permission: 'project.configure' },
  scan_ad_site_pages: { kind: 'per-call-permission', permission: 'ai.use' },
  update_ad_site_pages: { kind: 'per-call-permission', permission: 'ai.use' },
  upload_ad_site_page_clip: { kind: 'per-call-permission', permission: 'ai.use' },
  get_ad_site_page_screenshot: { kind: 'per-call-permission', permission: 'ai.use' },
  use_ad_scroll_clip: { kind: 'per-call-permission', permission: 'ai.use' },
  manage_ad_scene_media: { kind: 'per-call-permission', permission: 'ai.use' },
  suggest_ad_keywords: { kind: 'per-call-permission', permission: 'ai.use' },
  vocalize_ad_script: { kind: 'per-call-permission', permission: 'ai.use' },
  list_ad_gallery: { kind: 'per-call-permission', permission: 'ai.use' },
  manage_ad_gallery_asset: { kind: 'per-call-permission', permission: 'ai.use' },
  list_ad_share_links: { kind: 'per-call-permission', permission: 'project.configure' },
  create_ad_share_link: { kind: 'per-call-permission', permission: 'project.configure' },
  revoke_ad_share_link: { kind: 'per-call-permission', permission: 'project.configure' },
  list_ad_client_feedback: { kind: 'per-call-permission', permission: 'ai.use' },
  manage_ad_client_feedback: { kind: 'per-call-permission', permission: 'ai.use' },
  // Autonomous Growth Pilot (`mcp-growth-pilot-tools.ts`): pilot + creative proposals on `ai.use` (live publish/activate elevates to `automation.execute`), budgets on `automation.execute`, thresholds on `project.manage`.
  get_growth_pilot: { kind: 'per-call-permission', permission: 'ai.use' },
  start_growth_pilot: { kind: 'per-call-permission', permission: 'ai.use' },
  advance_growth_pilot: { kind: 'per-call-permission', permission: 'ai.use' },
  set_growth_pilot_paused: { kind: 'per-call-permission', permission: 'ai.use' },
  request_growth_pilot_target: { kind: 'per-call-permission', permission: 'ai.use' },
  update_growth_pilot_target: { kind: 'per-call-permission', permission: 'ai.use' },
  set_growth_pilot_target_budget: { kind: 'per-call-permission', permission: 'automation.execute' },
  decide_growth_pilot_proposal: { kind: 'per-call-permission', permission: 'ai.use' },
  get_growth_pilot_performance: { kind: 'per-call-permission', permission: 'ai.use' },
  get_growth_pilot_settings: { kind: 'per-call-permission', permission: 'project.manage' },
  update_growth_pilot_settings: { kind: 'per-call-permission', permission: 'project.manage' },
  // Campaign Automation & Campaign Ops (`mcp-automation-tools.ts`): money-moving actions on `automation.execute` / `automation.approve` (OAuth-only).
  list_automation_targets: { kind: 'per-call-permission', permission: 'automation.execute' },
  sync_automation_targets: { kind: 'per-call-permission', permission: 'automation.execute' },
  list_automation_actions: { kind: 'per-call-permission', permission: 'automation.execute' },
  propose_campaign_change: { kind: 'per-call-permission', permission: 'automation.execute' },
  reject_action: { kind: 'per-call-permission', permission: 'automation.approve' },
  execute_action: { kind: 'per-call-permission', permission: 'automation.execute' },
  verify_action: { kind: 'per-call-permission', permission: 'automation.execute' },
  rollback_action: { kind: 'per-call-permission', permission: 'automation.execute' },
  get_automation_guardrails: { kind: 'per-call-permission', permission: 'automation.execute' },
  update_automation_guardrails: { kind: 'per-call-permission', permission: 'automation.execute' },
  get_automation_kill_switch: { kind: 'per-call-permission', permission: 'automation.execute' },
  set_automation_kill_switch: { kind: 'per-call-permission', permission: 'automation.execute' },
  get_campaign_ops_overview: { kind: 'connection-scope', permission: 'mcp.read' },
  set_campaign_target: { kind: 'per-call-permission', permission: 'dashboards.write' },
  // Analytics, Boards, Segments, Win Rules, Experiments, Growth Intelligence, Alerts (`mcp-analytics-tools.ts`).
  list_boards: { kind: 'connection-scope', permission: 'mcp.read' },
  get_board: { kind: 'connection-scope', permission: 'mcp.read' },
  create_board: { kind: 'per-call-permission', permission: 'dashboards.write' },
  update_board: { kind: 'per-call-permission', permission: 'dashboards.write' },
  delete_board: { kind: 'per-call-permission', permission: 'dashboards.write' },
  update_goal: { kind: 'per-call-permission', permission: 'dashboards.write' },
  update_segment: { kind: 'per-call-permission', permission: 'dashboards.write' },
  delete_segment: { kind: 'per-call-permission', permission: 'dashboards.write' },
  get_segment_members: { kind: 'connection-scope', permission: 'mcp.read' },
  suggest_segments: { kind: 'per-call-permission', permission: 'dashboards.write' },
  sync_segment_to_crm: { kind: 'per-call-permission', permission: 'dashboards.write' },
  manage_win_rule: { kind: 'per-call-permission', permission: 'dashboards.write' },
  list_win_events: { kind: 'connection-scope', permission: 'mcp.read' },
  get_experiment_results: { kind: 'connection-scope', permission: 'mcp.read' },
  get_growth_intelligence: { kind: 'connection-scope', permission: 'mcp.read' },
  manage_rep_collection: { kind: 'per-call-permission', permission: 'dashboards.write' },
  check_tracking_alerts: { kind: 'per-call-permission', permission: 'schema.write' },
  check_mix_and_composition_alerts: { kind: 'per-call-permission', permission: 'ingest.write' },
  // Platform, Data Pipeline, Plugins, Resources, Keys, Members, Quotas, Audit Log, TV Pairings (`mcp-platform-tools.ts`).
  ingest_records: { kind: 'per-call-permission', permission: 'ingest.write' },
  manage_hook_endpoint: { kind: 'per-call-permission', permission: 'ingest.write' },
  list_hook_deliveries: { kind: 'per-call-permission', permission: 'ingest.write' },
  list_field_mappings: { kind: 'per-call-permission', permission: 'ingest.write' },
  manage_field_mapping: { kind: 'per-call-permission', permission: 'ingest.write' },
  list_quarantined_records: { kind: 'per-call-permission', permission: 'ingest.write' },
  resolve_quarantined_record: { kind: 'per-call-permission', permission: 'ingest.write' },
  get_pipeline_status: { kind: 'per-call-permission', permission: 'ingest.write' },
  recover_pipeline_messages: { kind: 'per-call-permission', permission: 'ingest.write' },
  list_orchestration_runs: { kind: 'per-call-permission', permission: 'ingest.write' },
  trigger_orchestration_run: { kind: 'per-call-permission', permission: 'ingest.write' },
  sync_schema_marts: { kind: 'per-call-permission', permission: 'schema.write' },
  list_plugins: { kind: 'per-call-permission', permission: 'plugin.install' },
  manage_plugin: { kind: 'per-call-permission', permission: 'plugin.install' },
  run_source_plugin: { kind: 'per-call-permission', permission: 'plugin.install' },
  list_ad_connections: { kind: 'connection-scope', permission: 'mcp.read' },
  check_ad_connection: { kind: 'per-call-permission', permission: 'resources.manage' },
  get_onboarding_state: { kind: 'per-call-permission', permission: 'project.manage' },
  update_onboarding: { kind: 'per-call-permission', permission: 'project.manage' },
  get_project_settings: { kind: 'connection-scope', permission: 'mcp.read' },
  set_session_replay_template: { kind: 'per-call-permission', permission: 'project.manage' },
  list_org_people: { kind: 'connection-scope', permission: 'mcp.read' },
  list_project_resources: { kind: 'connection-scope', permission: 'mcp.read' },
  request_resource_attachment: { kind: 'per-call-permission', permission: 'project.manage' },
  manage_org_resource_library: { kind: 'per-call-permission', permission: 'resources.manage' },
  manage_api_keys_and_grants: { kind: 'per-call-permission', permission: 'keys.manage' },
  manage_team_members: { kind: 'per-call-permission', permission: 'members.manage' },
  get_cost_guardrail: { kind: 'per-call-permission', permission: 'project.manage' },
  set_cost_guardrail: { kind: 'per-call-permission', permission: 'project.manage' },
  query_audit_log: { kind: 'per-call-permission', permission: 'audit.read' },
  manage_tv_pairings: { kind: 'per-call-permission', permission: 'dashboards.write' },
  // Composite MCP-native workspace power tools (`mcp-workspace-tools.ts`): read-only, internally degrade by caller permissions and enforce `pii.read` on Customer 360.
  whoami: { kind: 'connection-scope', permission: 'mcp.read' },
  get_project_overview: { kind: 'connection-scope', permission: 'mcp.read' },
  get_pending_approvals: { kind: 'connection-scope', permission: 'mcp.read' },
  search_workspace: { kind: 'connection-scope', permission: 'mcp.read' },
  get_customer_360: { kind: 'connection-scope', permission: 'mcp.read' },
  diagnose_tracking_end_to_end: { kind: 'connection-scope', permission: 'mcp.read' },
  get_executive_digest: { kind: 'connection-scope', permission: 'mcp.read' },
};

const TOOL_FILES = [
  'mcp-tools.ts',
  'mcp-act-tools.ts',
  'mcp-admin-tools.ts',
  'mcp-setup-tools.ts',
  'mcp-ad-studio-tools.ts',
  'mcp-growth-pilot-tools.ts',
  'mcp-automation-tools.ts',
  'mcp-analytics-tools.ts',
  'mcp-platform-tools.ts',
  'mcp-workspace-tools.ts',
];

function readToolFile(name: string): string {
  return readFileSync(path.join(__dirname, name), 'utf8');
}

function findRegisteredToolNames(source: string): string[] {
  const names: string[] = [];
  const pattern = /server\.registerTool\(\s*'([^']+)'/g;
  for (const match of source.matchAll(pattern)) {
    names.push(match[1]);
  }
  return names;
}

describe('MCP tool registry is a maintained, isolation-gated inventory (KAN-77)', () => {
  it('every server.registerTool(...) call in mcp-tools.ts/mcp-act-tools.ts is listed in EXPECTED_TOOLS', () => {
    const found = TOOL_FILES.flatMap((file) => findRegisteredToolNames(readToolFile(file)));
    expect(found.length).toBeGreaterThan(0);

    const unlisted = found.filter((name) => !(name in EXPECTED_TOOLS));
    if (unlisted.length > 0) {
      throw new Error(
        `New MCP tool(s) not registered in EXPECTED_TOOLS: ${unlisted.join(', ')}. Add an entry with its gate here, and an isolation scenario in mcp.controller.e2e.spec.ts.`,
      );
    }

    const stale = Object.keys(EXPECTED_TOOLS).filter((name) => !found.includes(name));
    if (stale.length > 0) {
      throw new Error(`Stale EXPECTED_TOOLS entr(y/ies) for tool(s) no longer registered: ${stale.join(', ')}`);
    }
  });

  it('every act tool requires a specific permission beyond the shared connection-level mcp.read gate', () => {
    const actToolGates = Object.values(EXPECTED_TOOLS).filter((gate) => gate.kind === 'per-call-permission');
    expect(actToolGates.length).toBeGreaterThan(0);
    for (const gate of actToolGates) {
      expect(gate.permission).not.toBe('mcp.read');
    }
  });

  /**
   * A dual-gated tool still has to put a real permission in front of the half
   * that writes — the read-level path exists for previews only, and must never
   * become the gate on the mutating branch (KAN-175).
   */
  it('a tool whose permission varies still gates its writing path above mcp.read', () => {
    const varying = Object.values(EXPECTED_TOOLS).filter((gate) => gate.kind === 'per-call-permission-varies');
    expect(varying.length).toBeGreaterThan(0);
    for (const gate of varying) {
      expect(gate.writePermission).not.toBe('mcp.read');
      expect(gate.readOnlyPermission).toBe('mcp.read');
      expect(gate.readOnlyWhen.length).toBeGreaterThan(0);
    }
  });

  it('every tool call is wrapped in auditedToolHandler (KAN-77: "all calls audited")', () => {
    for (const file of TOOL_FILES) {
      const source = readToolFile(file);
      const registrations = source.split('server.registerTool(').slice(1);
      const unaudited = registrations.filter((chunk) => !chunk.includes('auditedToolHandler'));
      if (unaudited.length > 0) {
        throw new Error(`${file} has a server.registerTool(...) call whose handler isn't wrapped in auditedToolHandler`);
      }
    }
  });

  it('every MCP resource and prompt registration routes through recordMcpAudit and enforces AI permissions where applicable', () => {
    const resourcesSource = readToolFile('mcp-resources.ts');
    const promptsSource = readToolFile('mcp-prompts.ts');
    expect(resourcesSource).toContain('recordMcpAudit');
    expect(resourcesSource).toContain('mcpCallerHasPermission(auth, requiredPermission)');
    expect(resourcesSource).toContain("'ai.use'");
    expect(promptsSource).toContain('recordMcpAudit');
  });
});
