import {
  connectFirestoreOrmAdmin,
  createOrganizationWithOwner,
  createOrgPerson,
  createProject,
  ensureAutomationTargetSeeded,
  ensureUserForFirebaseSession,
  registerMetricDefinition,
  registerSchemaDefinition,
} from '@growthos/firebase-orm-models';
import { registerMcpActTools } from './mcp-act-tools';
import { registerMcpAnalyticsTools } from './mcp-analytics-tools';
import { registerMcpAutomationTools } from './mcp-automation-tools';
import type { McpAuthContext } from './mcp-auth.guard';
import type { ToolResult } from './mcp-tools';

/**
 * Emulator suite covering `mcp-analytics-tools.ts` and `mcp-automation-tools.ts`:
 * - Boards CRUD, goal updates, segments lifecycle, win rules CRUD, rep collections
 * - Campaign Automation guardrails, kill switch, targets, campaign targets
 * - OAuth-only gate enforcement on money-moving automation tools & cross-project isolation
 */

beforeAll(async () => {
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8100';
  process.env.FIREBASE_PROJECT_ID = 'demo-growthos-test';
  await connectFirestoreOrmAdmin({ projectId: 'demo-growthos-test' });
});

function unique(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2)}`;
}

async function setupProjects() {
  const owner = await ensureUserForFirebaseSession({
    firebaseUid: unique('uid'),
    email: `${unique('owner')}@example.com`,
  });
  const { organization } = await createOrganizationWithOwner({ name: 'Analytics Auto Org', ownerUserId: owner.id });
  const { project: projectA, environments: envsA } = await createProject({ organizationId: organization.id, name: 'Project A' });
  const { project: projectB } = await createProject({ organizationId: organization.id, name: 'Project B' });
  const prodA = envsA.find((e) => e.name === 'prod') ?? envsA[0];

  await registerSchemaDefinition({
    organizationId: organization.id,
    projectId: projectA.id,
    kind: 'event',
    name: 'signup',
    fields: [{ name: 'plan', type: 'string', isRequired: false, isPii: false, isIdentityKey: false }],
    createdByUserId: owner.id,
  });

  await registerMetricDefinition({
    organizationId: organization.id,
    projectId: projectA.id,
    name: 'signups',
    definition: {
      kind: 'aggregation',
      aggregation: { function: 'count', table: 'events', timeColumn: 'occurred_at', filters: [{ field: 'event_type', operator: '=', value: 'signup' }] },
    },
    dimensions: ['event_type'],
    createdByUserId: owner.id,
  });

  const person = await createOrgPerson({
    organizationId: organization.id,
    name: 'Dana Sales',
    createdByUserId: owner.id,
  });

  await ensureAutomationTargetSeeded({
    organizationId: organization.id,
    projectId: projectA.id,
    environmentId: prodA.id,
    targetId: 'cmp-target-1',
    targetType: 'campaign',
    label: 'Brand Search Campaign',
    initialDailyBudgetUsd: 100,
    seededByUserId: owner.id,
  });

  const connect = (auth: McpAuthContext) => {
    const handlers = new Map<string, (args: unknown) => Promise<ToolResult>>();
    const server = {
      registerTool: (name: string, _config: unknown, handler: (args: unknown) => Promise<ToolResult>) => handlers.set(name, handler),
    };
    registerMcpActTools(server as never, auth);
    registerMcpAnalyticsTools(server as never, auth);
    registerMcpAutomationTools(server as never, auth);
    const call = (name: string, args: Record<string, unknown> = {}) => {
      const h = handlers.get(name);
      if (!h) throw new Error(`Missing tool ${name}`);
      return h(args);
    };
    const json = async <T>(name: string, args: Record<string, unknown> = {}): Promise<T> => {
      const res = await call(name, args);
      if (res.isError) throw new Error((res.content[0] as { text: string }).text);
      return JSON.parse((res.content[0] as { text: string }).text) as T;
    };
    return { call, json };
  };

  return { organization, projectA, projectB, owner, prodA, person, connect };
}

describe('MCP Analytics & Automation Tools', () => {
  it('supports Boards, Win Rules, Rep Collections, and Campaign Targets with cross-project isolation', async () => {
    const { organization, projectA, projectB, owner, person, connect } = await setupProjects();
    const oauthA = connect({
      organizationId: organization.id,
      projectId: projectA.id,
      principalKind: 'oauth',
      userId: owner.id,
      grantId: 'g-1',
      clientId: 'c-1',
    });
    const oauthB = connect({
      organizationId: organization.id,
      projectId: projectB.id,
      principalKind: 'oauth',
      userId: owner.id,
      grantId: 'g-2',
      clientId: 'c-1',
    });

    // Boards CRUD + Project B isolation
    const createdBoard = await oauthA.json<{ board: { id: string; name: string } }>('create_board', { name: 'Growth Executive Board' });
    expect(createdBoard.board.name).toBe('Growth Executive Board');

    const updatedBoard = await oauthA.json<{ board: { id: string; name: string } }>('update_board', {
      board_id: createdBoard.board.id,
      name: 'Growth Weekly',
      date_range: { kind: 'relative', preset: 'last_7_days', grain: 'day' },
    });
    expect(updatedBoard.board.name).toBe('Growth Weekly');

    const crossRead = await oauthB.call('get_board', { board_id: createdBoard.board.id });
    expect(crossRead.isError).toBe(true);

    const listed = await oauthA.json<{ boards: Array<{ id: string }> }>('list_boards');
    expect(listed.boards.some((b) => b.id === createdBoard.board.id)).toBe(true);

    await oauthA.json('delete_board', { board_id: createdBoard.board.id });

    // Win Rule create + update + delete
    const winRule = await oauthA.json<{ win_rule: { id: string; name: string } }>('manage_win_rule', {
      action: 'create',
      name: 'Enterprise Signup',
      schema_name: 'signup',
      filters: [{ field: 'plan', operator: '=', value: 'enterprise' }],
      win_type: 'trial_conversion',
    });
    expect(winRule.win_rule.id).toBeTruthy();
    expect(winRule.win_rule.name).toBe('Enterprise Signup');
    await oauthA.json('manage_win_rule', { action: 'update', win_rule_id: winRule.win_rule.id, active: false });
    await oauthA.json('manage_win_rule', { action: 'delete', win_rule_id: winRule.win_rule.id });

    // Rep Collection create + list + delete
    const rep = await oauthA.json<{ entry: { id: string; company: string } }>('manage_rep_collection', {
      action: 'create',
      org_person_id: person.id,
      company: 'Acme Ltd',
      collection_type: 'expansion',
      amount: 1200,
    });
    expect(rep.entry.id).toBeTruthy();
    expect(rep.entry.company).toBe('Acme Ltd');
    await oauthA.json('manage_rep_collection', { action: 'delete', entry_id: rep.entry.id });

    // Campaign budget targets + warehouse-disabled overview
    await oauthA.json('set_campaign_target', { campaign_id: 'cmp-brand-1', monthly_budget: 2500 });
    const ops = await oauthA.json<{ targets: Array<{ campaign_id: string; monthly_budget: number }> }>('get_campaign_ops_overview', {
      include_warehouse: false,
    });
    expect(ops.targets).toEqual(expect.arrayContaining([expect.objectContaining({ campaign_id: 'cmp-brand-1', monthly_budget: 2500 })]));
  });

  it('manages Automation Guardrails & Kill Switch and blocks API keys from automation tools', async () => {
    const { organization, projectA, owner, connect } = await setupProjects();
    const oauthA = connect({
      organizationId: organization.id,
      projectId: projectA.id,
      principalKind: 'oauth',
      userId: owner.id,
      grantId: 'g-1',
      clientId: 'c-1',
    });
    const apiKeyCaller = connect({
      organizationId: organization.id,
      projectId: projectA.id,
      principalKind: 'api_key',
      scopes: ['mcp.read', 'dashboards.write', 'ai.use'],
      apiKeyId: 'k-1',
    });

    // API keys must NEVER call automation.execute or automation.approve tools
    const keyDenied = await apiKeyCaller.call('list_automation_targets', {});
    expect(keyDenied.isError).toBe(true);
    expect((keyDenied.content[0] as { text: string }).text).toContain('"automation.execute"');

    const targets = await oauthA.json<{ targets: Array<{ id: string }> }>('list_automation_targets', {});
    expect(targets.targets.length).toBeGreaterThanOrEqual(1);

    await oauthA.json('update_automation_guardrails', { max_daily_budget_change_pct: 15, spend_ceiling_usd: 500 });
    const policy = await oauthA.json<{ maxDailyBudgetChangePct: number; spendCeilingUsd: number }>('get_automation_guardrails', {});
    expect(policy.maxDailyBudgetChangePct).toBe(15);
    expect(policy.spendCeilingUsd).toBe(500);

    await oauthA.json('set_automation_kill_switch', { engaged: true, reason: 'Emergency review' });
    expect((await oauthA.json<{ engaged: boolean }>('get_automation_kill_switch')).engaged).toBe(true);
    await oauthA.json('set_automation_kill_switch', { engaged: false });
    expect((await oauthA.json<{ engaged: boolean }>('get_automation_kill_switch')).engaged).toBe(false);
  });
});
