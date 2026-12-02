# Connect to GrowthOS over MCP (v2.1.0 — Full Platform Control)

GrowthOS ships a first-party, full-platform [MCP](https://modelcontextprotocol.io) (Model Context Protocol)
server (`SERVER_VERSION = 2.1.0`) exposing **200 tools**, **11 live `growthos://project/*` Resources**, and
**7 curated workflow Prompts** so any MCP client — Claude Desktop, claude.ai connectors, IDEs (Cursor,
VS Code Copilot, Windsurf), Claude Code, or headless agents — can inspect, automate, operate, and administer an
entire GrowthOS project under the exact same permissions, guardrails, quota caps, and tamper-evident audit log as
the web app.

The public developer portal at **`/developers/mcp`** renders the live deployment endpoint and quick-start snippets.
`api.growthos.app` below is a placeholder for your deployment's API base URL.

---

## Before you start

- **Endpoint**: `POST {GROWTHOS_API_BASE_URL}/v1/mcp` — a single flat URL (`https://api.growthos.app/v1/mcp` in
  production, `http://localhost:3001/v1/mcp` in local dev). Your organization, project, and (for API keys)
  environment are derived strictly from the authenticated credential — never from request parameters.
- **Connection gate**: Any connection requires **`mcp.read`** on the target project.
- **Stateless transport**: Every `POST` authenticates independently using MCP Streamable HTTP (`GET`/`DELETE` return `405`).
- **Rate limit**: Each credential (API key or OAuth grant) gets 2 req/s sustained with 120 burst (`429` + `Retry-After`).

### OAuth 2.1 vs. Scoped API Keys

| Credential | Grantable permissions / scopes | Best for |
| --- | --- | --- |
| **OAuth 2.1 (PKCE)** | Full live user role bindings (all 20 platform permissions, including OAuth-only admin/human gates) | Claude Desktop, claude.ai, IDEs, operators, humans approving live ad campaigns & automation |
| **Scoped API key** | Least-privilege machine subset: `mcp.read`, `ingest.write`, `schema.write`, `metrics.write`, `dashboards.read`, `dashboards.write`, `project.configure`, `data.export`, `ai.use` | Headless agents, CI, webhooks, nightly digests, automated ingest & Ad Studio asset prep |

**Human-only (OAuth-only) permissions — NEVER grantable to API keys (`packages/shared/src/policy/api-key-scopes.ts`):**
- `automation.execute`, `automation.approve` — proposing/approving/executing live Google/Meta ad changes & budgets
- `plugin.install` — registering manifests, installing/running plugins, creating Meta lookalikes
- `project.manage` — onboarding steps, cost guardrails, session replay template, Growth Pilot thresholds
- `resources.manage` — managing org resource library (people/templates/credentials) and live connection checks
- `keys.manage` — renaming/revoking API keys and revoking MCP OAuth grants
- `members.manage` — inviting, re-roling, suspending, or removing organization/project members
- `audit.read` — reading org tamper-evident audit logs & chain verification
- `pii.read` — unmasking schema-declared PII fields in Customer 360 / segment member reads

---

## Connecting clients

### Claude Desktop & claude.ai custom connector

Claude Desktop and claude.ai automatically discover `/.well-known/oauth-authorization-server` and
`/.well-known/oauth-protected-resource`:

1. Open **Settings → Connectors → Add custom connector** and paste `https://api.growthos.app/v1/mcp`.
2. Sign in on the GrowthOS OAuth screen, pick the organization and project, and consent.
3. All GrowthOS tools, resources, and prompts matching your role immediately become available.

For `mcp-remote` bridge setups or API keys, see [`claude-desktop-config.api-key.example.json`](./claude-desktop-config.api-key.example.json)
and [`claude-desktop-config.oauth.example.json`](./claude-desktop-config.oauth.example.json).

### Headless-agent recipe

See [`packages/mcp-headless-example`](../../packages/mcp-headless-example):

```ts
import { asToolCaller, connectGrowthOsMcpClient, fetchWeeklyMetricDigest } from '@growthos/mcp-headless-example';

const client = await connectGrowthOsMcpClient({
  mcpUrl: 'https://api.growthos.app/v1/mcp',
  bearerToken: process.env.GROWTHOS_MCP_API_KEY!,
});

const digest = await fetchWeeklyMetricDigest(asToolCaller(client), { metric: 'cac' });
await client.close();
```

---

## MCP Resources (`growthos://project/*`)

Clients supporting MCP Resources can attach live JSON context straight into conversations (all reads are audited via `recordMcpAudit` and AI resources enforce `ai.use`):

| URI | Gate | Description |
| --- | --- | --- |
| `growthos://project/overview` | `mcp.read` | Project metadata, environments, funnel steps, counts, setup health scores |
| `growthos://project/capabilities` | `mcp.read` | Live principal identity, environment scope, and effective permissions |
| `growthos://project/schemas` | `mcp.read` | Active event, entity, and measure schemas with field definitions |
| `growthos://project/metrics` | `mcp.read` | Active metric definitions, display units, and catalog health warnings |
| `growthos://project/goals` | `mcp.read` | All project KPI goals, targets/ranges, deadlines, and status |
| `growthos://project/boards` | `mcp.read` | All dashboard boards and tile configurations |
| `growthos://project/setup-health` | `mcp.read` | Per-environment tracking requirement status and silent-schema alerts |
| `growthos://project/pending-approvals` | `mcp.read` | Permission-filtered counts of pending approvals and triage queues |
| `growthos://project/ad-studio/briefs` | `ai.use` | All Ad Studio briefs, narrator voice preset, product clip count, and creative readiness summary |
| `growthos://project/ad-studio/brand-kit` | `ai.use` | Brand Kit name, slogan, tone, avoided words, colors, logo metadata |
| `growthos://project/growth-pilot/status` | `ai.use` | Autonomous Growth Pilot status, targets, pending proposals, activity |

---

## MCP Prompts (7 ready-to-run playbooks)

| Prompt | Arguments | Workflow |
| --- | --- | --- |
| `weekly_executive_brief` | `locale?`, `focus_area?` | Generates executive KPI pace, insights, campaign payback, and decisions brief |
| `diagnose_metric_drop` | `metric_name`, `period?` | Investigates metric movement via period compare, decomposition, and tracking audit |
| `create_ad_campaign_from_url` | `site_url`, `language?`, `goal?` | End-to-end site scan, Brand Kit fill, autopilot creatives, inside-product clips/inspections, unified single-call TTS assembly, Hebrew nikud, and locale-aware share link |
| `review_pending_approvals` | `domain?` | Aggregates every pending action/proposal/request for human sign-off |
| `audit_and_fix_tracking` | `environment?` | Runs end-to-end setup, webhook, mapping, quarantine, and pipeline diagnostics |
| `optimize_live_campaigns` | `platform?`, `objective?` | Analyzes spend/payback/quality mix and drafts guardrail-checked campaign proposals |
| `setup_new_project` | `vertical?`, `site_url?` | Interactive onboarding checklist from metric pack selection through first board |

---

## Complete Tool Catalog (200 tools)

Every tool carries MCP `ToolAnnotations` (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`), per-parameter `.describe()`, strict tenant isolation, and `auditedToolHandler` logging.

### 1. Composite Workspace & Agent Power Tools (`mcp-workspace-tools.ts`, 7 tools)

| Tool | Gate | What it does |
| --- | --- | --- |
| `whoami` | `mcp.read` | Caller principal, org/project/env scope, effective permissions, capabilities map, deep web links |
| `get_project_overview` | `mcp.read` | Full workspace snapshot (metadata, counts, setup health, goals, optional Ad Studio/Pilot/Automation/Pipeline) |
| `get_pending_approvals` | `mcp.read` | Unified approval & triage inbox across permitted queues (automation, Growth Pilot, client feedback, resources, ingest) |
| `search_workspace` | `mcp.read` | Single cross-entity substring search across schemas, metrics, boards, goals, segments, win rules, plugins, briefs, targets |
| `get_customer_360` | `mcp.read` (+ `pii.read`) | Customer 360 lookup + recent wins + billing events; redacts schema `is_pii` fields without `pii.read` |
| `diagnose_tracking_end_to_end` | `mcp.read` (+ `ingest.write`) | End-to-end installation, setup health, alerts, broken metrics, coverage & pipeline diagnostic + action plan |
| `get_executive_digest` | `mcp.read` | Leadership brief combining goal pace, insights, campaign payback, Growth Pilot status, and pending counts |

### 2. Core Read, Metrics, Customer 360 & Validation (`mcp-tools.ts`, 12 tools)

- `list_metrics`, `describe_metric`, `query_metric`, `compare_periods`, `decompose`, `query_cohort`, `query_funnel`, `search_customers`, `validate_records`, `list_insights`, `list_segments`, `list_win_rules` (all `mcp.read`)

### 3. Analytics, Boards, Segments, Win Rules, Experiments & Vertical Intelligence (`mcp-analytics-tools.ts`, 18 tools + `mcp-act-tools.ts` `create_goal`, `create_segment`)

- **Boards (`mcp.read` / `dashboards.write`)**: `list_boards`, `get_board`, `create_board`, `update_board` (settings, compare period, global filters, tiles), `delete_board`
- **Goals (`dashboards.write`)**: `create_goal`, `update_goal`, `list_goals`, `get_goal_progress`, `set_goal_status`, `delete_goal`
- **Segments & Sync (`dashboards.write` / `mcp.read`)**: `create_segment`, `update_segment`, `delete_segment`, `get_segment_members`, `suggest_segments`, `sync_segment_to_crm`
- **Win Rules & Collections (`dashboards.write` / `mcp.read`)**: `manage_win_rule`, `list_win_events`, `manage_rep_collection`
- **Experiments, Vertical Reports & Alerts**: `get_experiment_results` (`mcp.read`), `get_growth_intelligence` (`mcp.read` — 10 vertical intelligence & record feed reports), `check_tracking_alerts` (`schema.write`), `check_mix_and_composition_alerts` (`ingest.write`)

### 4. Schemas, Metrics, Backfills, Webhooks, Field Mappings, Quarantine & Pipeline (`mcp-admin-tools.ts`, `mcp-setup-tools.ts`, `mcp-platform-tools.ts`)

- **Setup Diagnostics (`mcp.read`)**: `check_installation`, `get_ingest_health`, `get_setup_health`, `audit_installation_gaps`
- **Schemas & Metrics (`schema.write` / `metrics.write` / `mcp.read`)**: `list_warehouse_tables`, `list_schemas`, `register_schema`, `evolve_schema`, `apply_schema_manifest`, `sync_schema_marts`, `list_metric_versions`, `register_metric`, `evolve_metric`, `archive_metric`
- **Ingest, Webhooks, Mappings, Quarantine, Pipeline & Orchestration (`ingest.write`)**: `ingest_records`, `list_hook_endpoints` (`mcp.read`), `create_hook_endpoint`, `set_hook_signing_secret`, `manage_hook_endpoint`, `list_hook_deliveries`, `list_field_mappings`, `manage_field_mapping`, `list_quarantined_records`, `resolve_quarantined_record`, `get_pipeline_status`, `recover_pipeline_messages`, `list_orchestration_runs`, `trigger_orchestration_run`, `reexport_raw_records`, `purge_project_data`
- **Backfills & Project Config (`project.configure`)**: `set_backfill_endpoint`, `request_backfill`, `get_backfill_status` (`mcp.read`), `list_backfills` (`mcp.read`), `update_project_settings`, `archive_project`, `set_funnel` (`dry_run` supported on `mcp.read`)

### 5. AI Ad Studio (`mcp-ad-studio-tools.ts`, 74 tools)

Full creative studio from site URL to paused ads (`ai.use`, `project.configure` for Brand Kit / Share Links / limits, `automation.execute` OAuth-only for exports/publish):
- **Briefs & Site Extraction**: `list_ad_briefs`, `get_ad_brief`, `create_ad_brief`, `create_ad_brief_from_site`, `enrich_ad_brief_from_site`, `quick_revise_ad_brief`, `update_ad_brief`, `delete_ad_brief`, `plan_ad_brief`
- **Brand Kit & Logo**: `get_brand_kit`, `update_brand_kit`, `upload_brand_logo`
- **Scripts, Nikud & Voice**: `generate_ad_script`, `save_ad_script` (`preserve_visual_clips`), `rewrite_ad_scene`, `vocalize_ad_script` (`preserve_visual_clips`), `set_ad_voice` (`preserve_visual_clips`, refined `man_energetic` steady pace), `set_ad_narration_mode`, `set_ad_video_settings`
- **Images, References & Reusable Gallery**: `generate_ad_image_ideas`, `save_ad_image_ideas`, `render_ad_image`, `edit_ad_image`, `select_ad_image`, `get_ad_image`, `list_ad_references`, `add_ad_reference`, `get_ad_reference`, `delete_ad_reference`, `list_ad_gallery`, `manage_ad_gallery_asset`
- **Video, Unified TTS Assembly & In-Product Clips**: `render_ad_video`, `render_ad_scene`, `edit_ad_scene_clip`, `edit_all_ad_scene_clips`, `get_ad_video_status`, `assemble_ad_video` (synthesizes all voice-over segments in one unified single-call Gemini 3.8 TTS narration track), `scan_ad_site_pages`, `upload_ad_site_page_clip` (custom mobile/gameplay MP4 + thumbnail upload), `get_ad_site_page_screenshot`, `update_ad_site_pages` (metadata/narration edits while preserving uploaded videos + clip removal), `use_ad_scroll_clip`, `manage_ad_scene_media`, `record_product_walkthrough`, `list_product_walkthroughs`, `select_walkthrough_segments`
- **Keywords, Copy & Audiences**: `research_ad_keywords`, `suggest_ad_keywords`, `save_ad_keywords`, `write_search_ad`, `save_search_ad`, `get_ad_audiences`, `search_ad_interests`, `estimate_ad_reach`, `get_ad_performance_breakdown`, `set_ad_targeting`, `write_ad_copy`, `save_ad_copy`
- **Autopilot, Client Review Share Links & Feedback**: `start_ad_autopilot`, `advance_ad_autopilot`, `approve_ad_plan`, `get_ad_autopilot`, `cancel_ad_autopilot`, `list_ad_share_links`, `create_ad_share_link` (redesigned responsive review page + auto/explicit `locale`), `revoke_ad_share_link`, `list_ad_client_feedback`, `manage_ad_client_feedback`
- **Export & Limits**: `list_ad_export_destinations`, `export_ad_video`, `export_ad_image`, `publish_ad`, `get_ad_studio_usage`, `set_ad_studio_limits`

### 6. Autonomous Growth Pilot (`mcp-growth-pilot-tools.ts`, 11 tools)

- `get_growth_pilot`, `start_growth_pilot`, `advance_growth_pilot`, `set_growth_pilot_paused`, `request_growth_pilot_target`, `update_growth_pilot_target`, `decide_growth_pilot_proposal` (auto-elevates to `automation.execute` for live Meta publish/activate), `get_growth_pilot_performance` (`ai.use`)
- `set_growth_pilot_target_budget` (`automation.execute`, OAuth-only)
- `get_growth_pilot_settings`, `update_growth_pilot_settings` (`project.manage`, OAuth-only)

### 7. Campaign Automation & Campaign Ops (`mcp-automation-tools.ts`, 14 tools + `mcp-act-tools.ts` `propose_action`, `approve_action`)

- **OAuth-only Automation (`automation.execute` / `automation.approve`)**: `list_automation_targets`, `sync_automation_targets`, `list_automation_actions`, `propose_action`, `propose_campaign_change`, `approve_action`, `reject_action`, `execute_action`, `verify_action`, `rollback_action`, `get_automation_guardrails`, `update_automation_guardrails`, `get_automation_kill_switch`, `set_automation_kill_switch`
- **Campaign Ops**: `get_campaign_ops_overview` (`mcp.read`), `set_campaign_target` (`dashboards.write`)

### 8. Plugins, Connections, Resources, Admin & TV Wallboards (`mcp-platform-tools.ts`)

- **Plugins (`plugin.install`, OAuth-only)**: `list_plugins`, `manage_plugin`, `run_source_plugin`
- **Ad Connections**: `list_ad_connections` (`mcp.read`), `check_ad_connection` (`resources.manage`, OAuth-only — live token check, never leaks secrets)
- **Onboarding & Project Admin**: `get_onboarding_state` (`project.manage`), `update_onboarding` (`project.manage`), `get_project_settings` (`mcp.read`), `set_session_replay_template` (`project.manage`), `get_cost_guardrail` / `set_cost_guardrail` (`project.manage`)
- **Organization People & Resource Library**: `list_org_people` (`mcp.read`), `list_project_resources` (`mcp.read`), `request_resource_attachment` (`project.manage`), `manage_org_resource_library` (`resources.manage`, OAuth-only — sanitized credentials with `has_secret`, never `encrypted_secret`)
- **Security, Keys, Team & Displays (OAuth-only unless noted)**: `manage_api_keys_and_grants` (`keys.manage` — inspect/rename/configure/revoke, never mints keys or exposes hashes), `manage_team_members` (`members.manage`), `query_audit_log` (`audit.read` — optional cryptographic chain verification), `manage_tv_pairings` (`dashboards.write`)

---

## Security & Secret Guarantees

1. **Tenant & Environment Isolation**: Every read and mutation is scoped by the credential's `organizationId`, `projectId`, and (when bound to an API key) `environmentId`.
2. **No Secret Exposure**: MCP tools never return `encrypted_secret`, raw API keys, key hashes, hook signing secrets, TV device tokens, or demo login passwords.
3. **Human-in-the-Loop**: `automation.execute` and `automation.approve` require a live OAuth human role; publish actions create **PAUSED** campaigns and automation proposals run through guardrails before human approval.
4. **Full Audit Trail**: Every tool invocation, resource read, and prompt fetch is recorded in the organization's hash-chained audit log.
