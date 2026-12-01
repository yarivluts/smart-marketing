import {
  findUserById,
  listEnvironmentsForProject,
  listRoleBindingsForUser,
  recordAuditLogEntry,
  toPolicyBindings,
  type KmsProvider,
} from '@growthos/firebase-orm-models';
import { can, isPlatformOperator, PERMISSIONS, type Permission } from '@growthos/shared';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import { getServerKmsProvider, VaultNotConfiguredError } from '../vault/kms-provider';
import { mcpCallerHasPermission } from './mcp-act-authorization';
import type { McpAuthContext } from './mcp-auth.guard';
import { errorResult, type ToolResult } from './mcp-tools';

/**
 * Shared security, scoping, KMS, environment-resolution, audit, and MCP ToolAnnotation helpers used
 * across all MCP tool, resource, and prompt modules.
 */

export const READ_ONLY_ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

export const EXTERNAL_READ_ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
};

export const WRITE_ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
};

export const IDEMPOTENT_WRITE_ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

export const DESTRUCTIVE_ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: false,
};

export const EXTERNAL_WRITE_ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: true,
};

export function actorId(auth: McpAuthContext): string {
  return auth.userId ?? auth.apiKeyId ?? 'unknown-mcp-caller';
}

export function actorType(auth: McpAuthContext): 'user' | 'api_key' {
  return auth.principalKind === 'api_key' ? 'api_key' : 'user';
}

export function insufficientPermissionMessage(auth: McpAuthContext, permission: string): string {
  if (auth.principalKind === 'api_key') {
    return `This API key does not carry the "${permission}" scope required for this tool.`;
  }
  return `This MCP connection's user does not currently hold "${permission}" for this project.`;
}

/**
 * Resolves the caller's live effective permissions for `auth.organizationId` / `auth.projectId` in
 * a single role-binding read — useful for `whoami` and composite tools/resources that degrade by
 * section instead of failing on one sub-permission.
 */
export async function resolveCallerPermissions(auth: McpAuthContext): Promise<Set<Permission>> {
  if (auth.principalKind === 'api_key') {
    const scopeSet = new Set<string>(auth.scopes ?? []);
    return new Set(PERMISSIONS.filter((permission) => scopeSet.has(permission)));
  }
  if (!auth.userId) {
    return new Set();
  }
  const bindings = await listRoleBindingsForUser(auth.userId, [auth.organizationId]);
  const policyBindings = toPolicyBindings(bindings);
  const principal = { type: 'user' as const, id: auth.userId };
  const context = { orgId: auth.organizationId, projectId: auth.projectId };
  return new Set(PERMISSIONS.filter((permission) => can(policyBindings, principal, permission, context)));
}

export async function mcpCallerIsPlatformOperator(
  auth: McpAuthContext,
  env: Readonly<Record<string, string | undefined>> = process.env,
): Promise<boolean> {
  if (auth.principalKind !== 'oauth' || !auth.userId) return false;
  const user = await findUserById(auth.userId);
  return isPlatformOperator(user?.email ?? null, env);
}

/**
 * Checks `permission` fresh on every invocation via `mcpCallerHasPermission`, then runs `handler`
 * and translates known domain errors through `describeError`. Unrecognized errors bubble up to
 * the MCP SDK handler and are still audited by `auditedToolHandler`.
 */
export async function runPermissionGatedTool<Args>(
  auth: McpAuthContext,
  permission: Permission,
  args: unknown,
  handler: (args: Args) => Promise<ToolResult>,
  describeError: (error: unknown) => string,
): Promise<ToolResult> {
  if (!(await mcpCallerHasPermission(auth, permission))) {
    return errorResult(insufficientPermissionMessage(auth, permission));
  }
  try {
    return await handler(args as Args);
  } catch (error) {
    return errorResult(describeError(error));
  }
}

export function resolveKmsBestEffort(): KmsProvider | undefined {
  try {
    return getServerKmsProvider();
  } catch (err) {
    if (err instanceof VaultNotConfiguredError) {
      return undefined;
    }
    throw err;
  }
}

export interface ResolvedTargetEnvironment {
  environmentId: string;
  environmentName: string;
}

/**
 * Resolves the environment an MCP tool should operate in while enforcing API-key environment
 * isolation (`KAN-28`): an API key may never target an environment other than its own `environmentId`,
 * whereas a project-wide OAuth grant may specify an environment by name (`dev`/`staging`/`prod`) or
 * id and otherwise defaults to `prod` (or the first provisioned environment).
 */
export async function resolveTargetEnvironment(
  auth: McpAuthContext,
  requested?: string,
): Promise<ResolvedTargetEnvironment | { error: ToolResult }> {
  const environments = await listEnvironmentsForProject(auth.organizationId, auth.projectId);
  if (environments.length === 0) {
    return { error: errorResult('This project has no environments provisioned.') };
  }

  const trimmed = requested?.trim();
  if (auth.environmentId !== undefined) {
    const bound = environments.find((env) => env.id === auth.environmentId);
    if (!bound) {
      return { error: errorResult('The environment bound to this API key no longer exists.') };
    }
    if (trimmed && trimmed !== bound.id && trimmed !== bound.name) {
      return {
        error: errorResult(
          `This API key is bound to the "${bound.name}" environment and cannot target "${trimmed}". Omit environment or use "${bound.name}".`,
        ),
      };
    }
    return { environmentId: bound.id, environmentName: bound.name };
  }

  if (trimmed) {
    const matched = environments.find((env) => env.id === trimmed || env.name === trimmed);
    if (!matched) {
      return {
        error: errorResult(
          `Unknown environment "${trimmed}". Available environments: ${environments.map((env) => env.name).join(', ')}.`,
        ),
      };
    }
    return { environmentId: matched.id, environmentName: matched.name };
  }

  const defaultEnv = environments.find((env) => env.name === 'prod') ?? environments[0];
  return { environmentId: defaultEnv.id, environmentName: defaultEnv.name };
}

export function webAppBaseUrl(): string | null {
  const base = process.env.GROWTHOS_WEB_APP_URL?.trim().replace(/\/+$/, '');
  return base && base.length > 0 ? base : null;
}

export function projectWebUrl(auth: McpAuthContext, subPath: string): string | null {
  const base = webAppBaseUrl();
  if (!base) return null;
  const suffix = subPath.startsWith('/') ? subPath : `/${subPath}`;
  return `${base}/en/orgs/${auth.organizationId}/projects/${auth.projectId}${suffix}`;
}

export async function recordMcpAudit(
  auth: McpAuthContext,
  params: { action: string; targetType: string; targetId: string; summary: string },
): Promise<void> {
  try {
    await recordAuditLogEntry({
      organizationId: auth.organizationId,
      projectId: auth.projectId,
      ...(auth.environmentId ? { environmentId: auth.environmentId } : {}),
      actorType: actorType(auth),
      actorId: actorId(auth),
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId,
      summary: params.summary,
      clientType: auth.principalKind === 'api_key' ? 'mcp_api_key' : 'mcp_oauth',
      clientId: auth.principalKind === 'api_key' ? auth.apiKeyId : auth.clientId,
    });
  } catch {
    // Best-effort audit logging: never turns a successful read/prompt call into an error.
  }
}
