import {
  connectFirestoreOrmAdmin,
  createOrganizationWithOwner,
  createProject,
  ensureUserForFirebaseSession,
  ingestBatch,
  listAuditLogEntriesForOrg,
  registerMetricDefinition,
  registerSchemaDefinition,
} from '@growthos/firebase-orm-models';
import { MCP_RESOURCE_URIS, registerMcpResources } from './mcp-resources';
import { MCP_PROMPT_NAMES, registerMcpPrompts } from './mcp-prompts';
import { registerMcpWorkspaceTools } from './mcp-workspace-tools';
import type { McpAuthContext } from './mcp-auth.guard';
import type { ToolResult } from './mcp-tools';

/**
 * Emulator suite for composite workspace power tools (`mcp-workspace-tools.ts`), live MCP
 * Resources (`mcp-resources.ts`), and curated MCP Prompts (`mcp-prompts.ts`).
 */

beforeAll(async () => {
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8100';
  process.env.FIREBASE_PROJECT_ID = 'demo-growthos-test';
  await connectFirestoreOrmAdmin({ projectId: 'demo-growthos-test' });
});

function unique(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2)}`;
}

async function setupWorkspace() {
  const owner = await ensureUserForFirebaseSession({
    firebaseUid: unique('uid'),
    email: `${unique('owner')}@example.com`,
  });
  const { organization } = await createOrganizationWithOwner({
    name: 'Workspace MCP Org',
    ownerUserId: owner.id,
  });
  const { project, environments } = await createProject({
    organizationId: organization.id,
    name: 'Workspace App',
  });
  const prod = environments.find((e) => e.name === 'prod') ?? environments[0];
  const dev = environments.find((e) => e.name === 'dev') ?? environments[0];

  await registerSchemaDefinition({
    organizationId: organization.id,
    projectId: project.id,
    kind: 'event',
    name: 'signup',
    fields: [{ name: 'plan', type: 'string', isRequired: false, isPii: false, isIdentityKey: false }],
    createdByUserId: owner.id,
  });

  await registerSchemaDefinition({
    organizationId: organization.id,
    projectId: project.id,
    kind: 'entity',
    name: 'customer',
    fields: [
      { name: 'email', type: 'string', isRequired: false, isPii: true, isIdentityKey: false },
      { name: 'company', type: 'string', isRequired: false, isPii: false, isIdentityKey: false },
    ],
    createdByUserId: owner.id,
  });

  await registerMetricDefinition({
    organizationId: organization.id,
    projectId: project.id,
    name: 'signups',
    definition: {
      kind: 'aggregation',
      aggregation: {
        function: 'count',
        table: 'events',
        timeColumn: 'occurred_at',
        filters: [{ field: 'event_type', operator: '=', value: 'signup' }],
      },
    },
    dimensions: ['event_type'],
    createdByUserId: owner.id,
  });

  await ingestBatch({
    organizationId: organization.id,
    projectId: project.id,
    environmentId: prod.id,
    input: {
      kind: 'event',
      records: [
        {
          event: 'signup',
          event_id: unique('idem'),
          ts: new Date().toISOString(),
          properties: { plan: 'pro' },
        },
      ],
    },
  });

  await ingestBatch({
    organizationId: organization.id,
    projectId: project.id,
    environmentId: prod.id,
    input: {
      kind: 'event',
      records: [
        {
          event: 'stripe_charge_failed',
          event_id: unique('idem'),
          ts: new Date().toISOString(),
          properties: { email: 'alice@secret-corp.example', amount: 49 },
        },
      ],
    },
  });

  const connectAll = (auth: McpAuthContext) => {
    const tools = new Map<string, (args: unknown) => Promise<ToolResult>>();
    const resources = new Map<string, (uri: URL) => Promise<{ contents: Array<{ uri: string; mimeType?: string; text: string }> }>>();
    const prompts = new Map<string, (args: unknown) => Promise<{ messages: Array<{ role: string; content: { type: string; text: string } }> }>>();

    const server = {
      registerTool: (name: string, _config: unknown, handler: (args: unknown) => Promise<ToolResult>) => tools.set(name, handler),
      registerResource: (
        _name: string,
        uri: string,
        _meta: unknown,
        handler: (u: URL) => Promise<{ contents: Array<{ uri: string; mimeType?: string; text: string }> }>,
      ) => resources.set(uri, handler),
      registerPrompt: (
        name: string,
        _config: unknown,
        handler: (args: unknown) => Promise<{ messages: Array<{ role: string; content: { type: string; text: string } }> }>,
      ) => prompts.set(name, handler),
    };

    registerMcpWorkspaceTools(server as never, auth);
    registerMcpResources(server as never, auth);
    registerMcpPrompts(server as never, auth);

    const callJson = async <T>(name: string, args: Record<string, unknown> = {}): Promise<T> => {
      const handler = tools.get(name);
      if (!handler) throw new Error(`Missing tool ${name}`);
      const res = await handler(args);
      if (res.isError) throw new Error((res.content[0] as { text: string }).text);
      return JSON.parse((res.content[0] as { text: string }).text) as T;
    };

    return { tools, resources, prompts, callJson };
  };

  return { organization, project, owner, prod, dev, connectAll };
}

describe('MCP Workspace Power Tools, Resources, and Prompts', () => {
  it('whoami returns caller scope, live permissions, and capabilities', async () => {
    const { organization, project, dev, connectAll } = await setupWorkspace();
    const apiAuth: McpAuthContext = {
      organizationId: organization.id,
      projectId: project.id,
      environmentId: dev.id,
      principalKind: 'api_key',
      scopes: ['mcp.read', 'ingest.write', 'ai.use'],
      apiKeyId: 'key-1',
    };
    const { callJson } = connectAll(apiAuth);
    const me = await callJson<{
      principal_kind: string;
      environment_scope: { mode: string; environment: { id: string; name: string } };
      permissions: string[];
      capabilities: Record<string, boolean>;
    }>('whoami');

    expect(me.principal_kind).toBe('api_key');
    expect(me.environment_scope.mode).toBe('bound');
    expect(me.environment_scope.environment.name).toBe('dev');
    expect(me.permissions).toEqual(['ai.use', 'ingest.write', 'mcp.read']);
    expect(me.capabilities.ad_studio_and_growth_pilot).toBe(true);
    expect(me.capabilities.campaign_automation_propose_execute).toBe(false);
  });

  it('get_project_overview, get_pending_approvals, search_workspace, diagnose_tracking_end_to_end, and get_executive_digest degrade safely without a warehouse', async () => {
    const { organization, project, owner, prod, connectAll } = await setupWorkspace();
    const oauthAuth: McpAuthContext = {
      organizationId: organization.id,
      projectId: project.id,
      principalKind: 'oauth',
      userId: owner.id,
      grantId: 'grant-1',
      clientId: 'client-1',
    };
    const { callJson } = connectAll(oauthAuth);

    const overview = await callJson<{
      project: { id: string; name: string };
      counts: { active_schemas: number; active_metrics: number };
      setup_health: unknown[];
    }>('get_project_overview', {});
    expect(overview.project.id).toBe(project.id);
    expect(overview.counts.active_schemas).toBeGreaterThanOrEqual(2);
    expect(overview.counts.active_metrics).toBeGreaterThanOrEqual(1);
    expect(overview.setup_health.length).toBeGreaterThanOrEqual(1);

    const inbox = await callJson<{ total_pending: number; automation_actions?: unknown; ingest_triage?: { open_quarantined_records_count: number } }>('get_pending_approvals');
    expect(typeof inbox.total_pending).toBe('number');
    expect(inbox.automation_actions).toBeDefined();
    expect(inbox.ingest_triage).toBeDefined();

    const searched = await callJson<{ total_hits: number; matches: { metrics: Array<{ name: string }> } }>('search_workspace', { query: 'sign' });
    expect(searched.total_hits).toBeGreaterThanOrEqual(2);
    expect(searched.matches.metrics.some((m) => m.name === 'signups')).toBe(true);

    const diagnosed = await callJson<{
      environment: { environmentName: string };
      setup_health: { connectedCount: number };
      action_plan: unknown[];
    }>('diagnose_tracking_end_to_end', { environment: prod.name });
    expect(diagnosed.environment.environmentName).toBe('prod');
    expect(diagnosed.setup_health.connectedCount).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(diagnosed.action_plan)).toBe(true);

    const digest = await callJson<{ active_goals_count: number; campaign_ops_payback: { available: boolean } }>('get_executive_digest');
    expect(digest.active_goals_count).toBe(0);
    expect(digest.campaign_ops_payback).toBeDefined();
    expect(typeof digest.campaign_ops_payback.available).toBe('boolean');
  });

  it('get_customer_360 enforces pii.read on schema-declared PII fields', async () => {
    const { organization, project, connectAll } = await setupWorkspace();
    const keyAuth: McpAuthContext = {
      organizationId: organization.id,
      projectId: project.id,
      principalKind: 'api_key',
      scopes: ['mcp.read'],
      apiKeyId: 'key-no-pii',
    };
    const { callJson } = connectAll(keyAuth);
    const res = await callJson<{ pii_read_granted: boolean; entities: { available: boolean } }>('get_customer_360', {
      query: 'cust-alice',
    });
    expect(res.pii_read_granted).toBe(false);
    expect(res.entities.available).toBe(false);
  });

  it('enforces ai.use on AI MCP Resources and audits all Resource reads and Prompt gets', async () => {
    const { organization, project, owner, connectAll } = await setupWorkspace();

    const limitedAuth: McpAuthContext = {
      organizationId: organization.id,
      projectId: project.id,
      principalKind: 'api_key',
      scopes: ['mcp.read'],
      apiKeyId: 'key-limited',
    };
    const limited = connectAll(limitedAuth);
    expect([...limited.resources.keys()]).toEqual([...MCP_RESOURCE_URIS]);
    expect([...limited.prompts.keys()]).toEqual([...MCP_PROMPT_NAMES]);

    const overviewRes = await limited.resources.get('growthos://project/overview')!(new URL('growthos://project/overview'));
    expect(overviewRes.contents[0].mimeType).toBe('application/json');
    expect(JSON.parse(overviewRes.contents[0].text)).toMatchObject({ project: { id: project.id } });

    await expect(
      limited.resources.get('growthos://project/ad-studio/brand-kit')!(new URL('growthos://project/ad-studio/brand-kit')),
    ).rejects.toThrow('"ai.use"');

    const oauthAuth: McpAuthContext = {
      organizationId: organization.id,
      projectId: project.id,
      principalKind: 'oauth',
      userId: owner.id,
      grantId: 'grant-1',
      clientId: 'client-1',
    };
    const full = connectAll(oauthAuth);
    const brandRes = await full.resources.get('growthos://project/ad-studio/brand-kit')!(new URL('growthos://project/ad-studio/brand-kit'));
    expect(JSON.parse(brandRes.contents[0].text)).toHaveProperty('has_logo');

    const promptRes = await full.prompts.get('create_ad_campaign_from_url')!({ site_url: 'https://example.com', language: 'he' });
    expect(promptRes.messages[0].content.text).toContain('create_ad_brief_from_site');
    expect(promptRes.messages[0].content.text).toContain('vocalize_ad_script');

    const entries = await listAuditLogEntriesForOrg(organization.id);
    expect(entries.some((e) => e.action === 'mcp.resource_read' && e.target_id === 'growthos://project/overview')).toBe(true);
    expect(entries.some((e) => e.action === 'mcp.resource_read_denied' && e.target_id === 'growthos://project/ad-studio/brand-kit')).toBe(true);
    expect(entries.some((e) => e.action === 'mcp.prompt_get' && e.target_id === 'create_ad_campaign_from_url')).toBe(true);
  });
});
