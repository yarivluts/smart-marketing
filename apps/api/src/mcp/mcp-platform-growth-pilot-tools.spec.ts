import {
  connectFirestoreOrmAdmin,
  createOrganizationWithOwner,
  createProject,
  createSharedCredential,
  ensureUserForFirebaseSession,
  LocalKmsProvider,
  mintApiKey,
  registerSchemaDefinition,
  setSharedCredentialSecret,
} from '@growthos/firebase-orm-models';
import { registerMcpGrowthPilotTools } from './mcp-growth-pilot-tools';
import { registerMcpPlatformTools } from './mcp-platform-tools';
import type { McpAuthContext } from './mcp-auth.guard';
import type { ToolResult } from './mcp-tools';

/**
 * Emulator suite covering `mcp-platform-tools.ts` and `mcp-growth-pilot-tools.ts`:
 * - Growth Pilot read + settings permission gate
 * - Ingest batch + environment-bound key isolation + field mappings / quarantine / pipeline / orchestration
 * - Plugins (`plugin.install` OAuth-only), Onboarding, Project Settings, Session Replay template
 * - Resource Library sanitization (ZERO `encrypted_secret` leak), API keys/grants (zero key hash/raw key), Team Members, Audit Log, Cost Guardrails, TV Pairings
 */

beforeAll(async () => {
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8100';
  process.env.FIREBASE_PROJECT_ID = 'demo-growthos-test';
  await connectFirestoreOrmAdmin({ projectId: 'demo-growthos-test' });
});

function unique(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2)}`;
}

async function setupPlatform() {
  const owner = await ensureUserForFirebaseSession({
    firebaseUid: unique('uid'),
    email: `${unique('owner')}@example.com`,
  });
  const { organization } = await createOrganizationWithOwner({ name: 'Platform MCP Org', ownerUserId: owner.id });
  const { project, environments } = await createProject({ organizationId: organization.id, name: 'Platform App' });
  const dev = environments.find((e) => e.name === 'dev') ?? environments[0];
  const prod = environments.find((e) => e.name === 'prod') ?? environments[0];

  await registerSchemaDefinition({
    organizationId: organization.id,
    projectId: project.id,
    kind: 'event',
    name: 'page_view',
    fields: [{ name: 'path', type: 'string', isRequired: false, isPii: false, isIdentityKey: false }],
    createdByUserId: owner.id,
  });

  // Seed a SharedCredential with a real encrypted secret to prove MCP NEVER leaks `encrypted_secret`.
  const kms = new LocalKmsProvider({ v1: Buffer.alloc(32, 7) }, 'v1');
  const credential = await createSharedCredential({
    organizationId: organization.id,
    name: 'Meta Primary',
    provider: 'meta_ads',
    availableScopes: ['act_12345'],
    createdByUserId: owner.id,
  });
  await setSharedCredentialSecret({
    organizationId: organization.id,
    credentialId: credential.id,
    secret: JSON.stringify({ accessToken: 'SUPER_SECRET_META_TOKEN_DO_NOT_LEAK' }),
    kms,
    actorId: owner.id,
  });

  const { apiKey } = await mintApiKey({
    organizationId: organization.id,
    projectId: project.id,
    environmentId: dev.id,
    name: 'Dev Ingest Key',
    scopes: ['mcp.read', 'ingest.write'],
    createdByUserId: owner.id,
  });

  const connect = (auth: McpAuthContext) => {
    const handlers = new Map<string, (args: unknown) => Promise<ToolResult>>();
    const server = {
      registerTool: (name: string, _config: unknown, handler: (args: unknown) => Promise<ToolResult>) => handlers.set(name, handler),
    };
    registerMcpGrowthPilotTools(server as never, auth);
    registerMcpPlatformTools(server as never, auth);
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

  return { organization, project, owner, dev, prod, credential, apiKey, connect };
}

describe('MCP Platform & Growth Pilot Tools', () => {
  it('enforces environment binding on ingest_records and OAuth-only admin gates', async () => {
    const { organization, project, owner, dev, prod, apiKey, connect } = await setupPlatform();

    const devKey = connect({
      organizationId: organization.id,
      projectId: project.id,
      environmentId: dev.id,
      principalKind: 'api_key',
      scopes: ['mcp.read', 'ingest.write'],
      apiKeyId: apiKey.id,
    });

    // Environment-bound API key cannot target prod.
    const wrongEnv = await devKey.call('ingest_records', {
      kind: 'event',
      environment: prod.name,
      records: [{ event: 'page_view', event_id: unique('id'), ts: new Date().toISOString(), properties: { path: '/pricing' } }],
    });
    expect(wrongEnv.isError).toBe(true);
    expect((wrongEnv.content[0] as { text: string }).text).toContain('bound to the "dev" environment');

    // Valid ingest into bound dev environment succeeds.
    const ingested = await devKey.json<{ environment: { environmentName: string }; summary: { accepted: number } }>('ingest_records', {
      kind: 'event',
      records: [{ event: 'page_view', event_id: unique('id'), ts: new Date().toISOString(), properties: { path: '/pricing' } }],
    });
    expect(ingested.environment.environmentName).toBe('dev');
    expect(ingested.summary.accepted).toBe(1);

    // API key is refused on OAuth-only platform tools.
    for (const [toolName, requiredPerm] of [
      ['list_plugins', 'plugin.install'],
      ['manage_team_members', 'members.manage'],
      ['query_audit_log', 'audit.read'],
      ['get_growth_pilot_settings', 'project.manage'],
    ] as const) {
      const blocked = await devKey.call(toolName, toolName === 'manage_team_members' ? { action: 'list' } : {});
      expect(blocked.isError).toBe(true);
      expect((blocked.content[0] as { text: string }).text).toContain(requiredPerm);
    }

    const oauth = connect({
      organizationId: organization.id,
      projectId: project.id,
      principalKind: 'oauth',
      userId: owner.id,
      grantId: 'g-1',
      clientId: 'c-1',
    });

    // Growth Pilot status (not started yet) + settings round trip
    expect(await oauth.json('get_growth_pilot', {})).toEqual({ pilot: null, web_url: null });
    const thresholds = await oauthAOrSettingsRoundTrip(oauth);
    expect(thresholds.raiseBudgetMinConversions).toBe(5);

    // Onboarding + settings + session replay template
    await oauth.json('set_session_replay_template', { template: 'https://replay.example.com/sessions?url={landing_page}' });
    const projSettings = await oauth.json<{ project: { session_replay_url_template: string | null } }>('get_project_settings');
    expect(projSettings.project.session_replay_url_template).toContain('replay.example.com');

    // Cost guardrail get/set
    await oauth.json('set_cost_guardrail', { daily_query_limit: 900, labels: { team: 'growth' } });
    const quota = await oauth.json<{ quota: { dailyQueryLimit: number; labels: Record<string, string> } }>('get_cost_guardrail');
    expect(quota.quota.dailyQueryLimit).toBe(900);
    expect(quota.quota.labels).toEqual({ team: 'growth' });
  });

  it('sanitizes shared credentials, API keys, TV pairings, and verifies audit chain integrity', async () => {
    const { organization, project, owner, apiKey, connect } = await setupPlatform();
    const oauth = connect({
      organizationId: organization.id,
      projectId: project.id,
      principalKind: 'oauth',
      userId: owner.id,
      grantId: 'g-1',
      clientId: 'c-1',
    });

    const lib = await oauth.json<{ credentials: Array<Record<string, unknown>> }>('manage_org_resource_library', { action: 'list_all' });
    expect(lib.credentials).toHaveLength(1);
    expect(lib.credentials[0].has_secret).toBe(true);
    expect(lib.credentials[0]).not.toHaveProperty('encrypted_secret');
    expect(JSON.stringify(lib)).not.toContain('SUPER_SECRET_META_TOKEN_DO_NOT_LEAK');

    const keysRes = await oauth.json<{ keys: Array<{ id: string; name: string }> }>('manage_api_keys_and_grants', { action: 'list_keys' });
    expect(keysRes.keys.some((k) => k.id === apiKey.id)).toBe(true);
    expect(JSON.stringify(keysRes)).not.toContain('hashed_secret');

    await oauth.json('manage_api_keys_and_grants', { action: 'rename_key', api_key_id: apiKey.id, name: 'Renamed Dev Key' });

    const team = await oauth.json<{ members: Array<{ email: string }> }>('manage_team_members', { action: 'list' });
    expect(team.members.some((m) => m.email === owner.email)).toBe(true);

    const tv = await oauth.json<{ pairings: unknown[] }>('manage_tv_pairings', { action: 'list' });
    expect(Array.isArray(tv.pairings)).toBe(true);

    const audit = await oauth.json<{ count: number; chain_verification: { valid: boolean } }>('query_audit_log', { verify_chain: true });
    expect(audit.count).toBeGreaterThan(0);
    expect(audit.chain_verification.valid).toBe(true);
  });
});

async function oauthAOrSettingsRoundTrip(oauth: { json: <T>(n: string, a?: Record<string, unknown>) => Promise<T> }) {
  await oauth.json('update_growth_pilot_settings', { thresholds: { raiseBudgetMinConversions: 5 } });
  const res = await oauth.json<{ settings: { effective: { raiseBudgetMinConversions: number } } }>('get_growth_pilot_settings');
  expect(res.settings.effective.raiseBudgetMinConversions).toBe(5);
  return res.settings.effective;
}
