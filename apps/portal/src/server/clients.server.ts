import "@tanstack/react-start/server-only";
import { runQuery } from "./management.server";
import { normalizeName, normalizeScopes } from "../lib/clients";
import { putProject } from "./control.server";
import { requireProjectAccess } from "./projects.server";
import { portalUserUuid } from "./session.server";
import type {
  AuditEvent,
  ClientSummary,
  ProjectRecord,
  SessionUser,
  SupabaseAuthUser,
  TokenStats,
} from "./types";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLIENT_ID_RE = /^cli_[a-f0-9]{24}$/;

function sqlLiteral(value: string): string {
  return `'${value.replace(/\0/g, "").replace(/'/g, "''")}'`;
}

function sqlNullableText(value: string | null | undefined): string {
  if (!value) return "null";
  return sqlLiteral(value);
}

function sqlArray(values: string[]): string {
  if (values.length === 0) return "array[]::text[]";
  return `array[${values.map(sqlLiteral).join(", ")}]::text[]`;
}

function assertClientId(value: string): string {
  if (!CLIENT_ID_RE.test(value)) throw new Error("Invalid client id.");
  return value;
}

function ownerStatement(ownerId: string, inner: string): string {
  const claims = JSON.stringify({ sub: ownerId, role: "authenticated" });
  const query = inner.trim().replace(/;+$/, "");
  const guarded = /\bwhere\b/i.test(query)
    ? `${query} and cfg.claims is not null`
    : `${query} where cfg.claims is not null`;
  return `with cfg as materialized (
  select set_config('request.jwt.claims', ${sqlLiteral(claims)}, false) as claims
)
select q.*
from cfg
cross join lateral (
  ${guarded}
) q;`;
}

function rowsFrom(payload: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(payload)) {
    if (payload.length > 0 && Array.isArray(payload[0])) {
      return (payload[payload.length - 1] ?? []) as Array<Record<string, unknown>>;
    }
    return payload as Array<Record<string, unknown>>;
  }
  if (payload && typeof payload === "object") {
    const result = (payload as { result?: unknown }).result;
    if (Array.isArray(result)) {
      if (result.length > 0 && Array.isArray(result[0])) {
        return (result[result.length - 1] ?? []) as Array<Record<string, unknown>>;
      }
      return result as Array<Record<string, unknown>>;
    }
  }
  return [];
}

async function ownerQuery(
  accessToken: string,
  user: SessionUser,
  project: ProjectRecord,
  sql: string,
): Promise<Array<Record<string, unknown>>> {
  const ownerId = await portalUserUuid(user.id);
  const payload = await runQuery(accessToken, project.ref, ownerStatement(ownerId, sql));
  return rowsFrom(payload);
}

function toClientSummary(row: Record<string, unknown>): ClientSummary {
  return {
    id: String(row.id ?? ""),
    name: String(row.name ?? ""),
    scopes: Array.isArray(row.scopes) ? row.scopes.map(String) : [],
    createdAt: String(row.created_at ?? ""),
    lastUsedAt: row.last_used_at ? String(row.last_used_at) : null,
    revokedAt: row.revoked_at ? String(row.revoked_at) : null,
    useCount: Number(row.use_count ?? 0),
  };
}

export const emptyTokenStats: TokenStats = {
  total: 0,
  activeClients: 0,
  lastIssuedAt: null,
  daily: [],
  topClients: [],
};

export async function getTokenStatsForProject(
  accessToken: string,
  user: SessionUser,
  project: ProjectRecord,
  days = 30,
): Promise<TokenStats> {
  const rows = await ownerQuery(
    accessToken,
    user,
    project,
    `select public.patiom_token_stats(${Math.max(1, Math.min(days, 365))}) as stats;`,
  );
  const stats = rows[0]?.stats;
  if (!stats || typeof stats !== "object") return emptyTokenStats;
  const record = stats as Partial<TokenStats>;
  return {
    total: Number(record.total ?? 0),
    activeClients: Number(record.activeClients ?? 0),
    lastIssuedAt: record.lastIssuedAt ? String(record.lastIssuedAt) : null,
    daily: Array.isArray(record.daily)
      ? record.daily.map((point) => ({
          date: String(point.date ?? ""),
          count: Number(point.count ?? 0),
        }))
      : [],
    topClients: Array.isArray(record.topClients)
      ? record.topClients.map((client) => ({
          clientId: String(client.clientId ?? ""),
          name: client.name ? String(client.name) : null,
          count: Number(client.count ?? 0),
        }))
      : [],
  };
}

export async function getProjectMetricsForSession(
  accessToken: string,
  user: SessionUser,
  project: ProjectRecord,
): Promise<{
  clientCount: number;
  revokedCount: number;
  tokens7d: number;
  activeClients7d: number;
}> {
  const [clients, stats] = await Promise.all([
    listClientsForProject(accessToken, user, project),
    getTokenStatsForProject(accessToken, user, project, 7).catch(() => emptyTokenStats),
  ]);
  const active = clients.filter((client) => !client.revokedAt);
  return {
    clientCount: active.length,
    revokedCount: clients.length - active.length,
    tokens7d: stats.total,
    activeClients7d: stats.activeClients,
  };
}

export async function adoptLegacyClients(
  accessToken: string,
  user: SessionUser,
  project: ProjectRecord,
): Promise<void> {
  const legacyOwnerId = project.legacyOwnerId;
  if (!legacyOwnerId) return;
  if (!UUID_RE.test(legacyOwnerId)) {
    project.legacyOwnerId = undefined;
    await putProject(project);
    return;
  }
  const ownerId = await portalUserUuid(user.id);
  await runQuery(
    accessToken,
    project.ref,
    [
      `update patiom.clients set user_id = ${sqlLiteral(ownerId)} where user_id = ${sqlLiteral(legacyOwnerId)};`,
      `update patiom.audit set user_id = ${sqlLiteral(ownerId)} where user_id = ${sqlLiteral(legacyOwnerId)};`,
    ].join("\n"),
  );
  project.legacyOwnerId = undefined;
  await putProject(project);
}

export async function listClientsForProject(
  accessToken: string,
  user: SessionUser,
  project: ProjectRecord,
): Promise<ClientSummary[]> {
  const rows = await ownerQuery(
    accessToken,
    user,
    project,
    "select id, name, scopes, created_at, last_used_at, revoked_at from public.patiom_list_clients();",
  );
  return rows.map(toClientSummary);
}

export async function getAuditEventsForProject(
  accessToken: string,
  user: SessionUser,
  project: ProjectRecord,
  options: { limit?: number; before?: string | null; event?: string | null } = {},
): Promise<AuditEvent[]> {
  const rawLimit = Number(options.limit ?? 50);
  const limit = Number.isFinite(rawLimit)
    ? Math.max(1, Math.min(Math.trunc(rawLimit), 100))
    : 50;
  const before = options.before ? `${sqlLiteral(options.before)}::timestamptz` : "null::timestamptz";
  const event = options.event ? sqlLiteral(options.event) : "null::text";
  const rows = await ownerQuery(
    accessToken,
    user,
    project,
    `select id, event, client_id, client_name, detail, created_at from public.patiom_audit_events(${limit}, ${before}, ${event});`,
  );
  return rows.map((row) => ({
    id: String(row.id ?? ""),
    event: String(row.event ?? ""),
    clientId: row.client_id ? String(row.client_id) : null,
    clientName: row.client_name ? String(row.client_name) : null,
    detail:
      row.detail && typeof row.detail === "object"
        ? {
            ...(typeof (row.detail as Record<string, unknown>).name === "string"
              ? { name: String((row.detail as Record<string, unknown>).name) }
              : {}),
            ...(Array.isArray((row.detail as Record<string, unknown>).scopes)
              ? {
                  scopes: ((row.detail as Record<string, unknown>).scopes as unknown[]).map(
                    String,
                  ),
                }
              : {}),
          }
        : null,
    createdAt: String(row.created_at ?? ""),
  }));
}

export async function getAuditEventsImpl(
  ref: string,
  options: { limit?: number; before?: string | null; event?: string | null } = {},
): Promise<AuditEvent[]> {
  const { user, project, accessToken } = await requireProjectAccess(ref);
  return getAuditEventsForProject(accessToken, user, project, options);
}

export async function listClientsImpl(ref: string): Promise<ClientSummary[]> {
  const { user, project, accessToken } = await requireProjectAccess(ref);
  return listClientsForProject(accessToken, user, project);
}


function toProviders(value: unknown, fallback: unknown): string[] {
  let list: unknown[] = [];
  if (Array.isArray(value)) {
    list = value;
  } else if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      // Not JSON; fall back to the provider field below.
    }
  }
  if (list.length === 0 && typeof fallback === "string" && fallback) {
    list = [fallback];
  }
  return [...new Set(list.map(String).filter(Boolean))];
}

function toAuthUser(row: Record<string, unknown>): SupabaseAuthUser {
  return {
    id: String(row.id ?? ""),
    email: String(row.email ?? ""),
    name: row.name ? String(row.name) : null,
    providers: toProviders(row.providers, row.provider),
    emailConfirmedAt: row.email_confirmed_at ? String(row.email_confirmed_at) : null,
    createdAt: String(row.created_at ?? ""),
    lastSignInAt: row.last_sign_in_at ? String(row.last_sign_in_at) : null,
  };
}

/**
 * Reads the project's Auth users through the Management API SQL endpoint.
 * The OAuth `auth:read` scope only covers auth config/SAML, not users, but
 * `database:write` already lets the dashboard run this minimal query.
 */
export async function searchAuthUsers(
  accessToken: string,
  project: ProjectRecord,
  query: string,
): Promise<SupabaseAuthUser[]> {
  const term = query.trim().slice(0, 100);
  const clauses = ["u.email is not null", "u.email <> ''"];
  if (term) {
    const contains = sqlLiteral(`%${term}%`);
    clauses.push(
      `(u.email ilike ${contains} or coalesce(u.raw_user_meta_data->>'full_name', '') ilike ${contains})`,
    );
  }

  const rows = rowsFrom(
    await runQuery(
      accessToken,
      project.ref,
      `select u.id, u.email,
              coalesce(
                nullif(u.raw_user_meta_data->>'full_name', ''),
                nullif(u.raw_user_meta_data->>'name', ''),
                nullif(u.raw_user_meta_data->>'user_name', ''),
                nullif(u.raw_user_meta_data->>'preferred_username', '')
              ) as name,
              u.raw_app_meta_data->>'provider' as provider,
              coalesce((
                select jsonb_agg(distinct i.provider)
                from auth.identities i
                where i.user_id = u.id
              ), '[]'::jsonb) as providers,
              u.email_confirmed_at, u.created_at, u.last_sign_in_at
       from auth.users u
       where ${clauses.join(" and ")}
       order by u.created_at desc
       limit 20;`,
    ),
  );
  return rows.map(toAuthUser);
}

export async function getAuthUserById(
  accessToken: string,
  project: ProjectRecord,
  id: string,
): Promise<SupabaseAuthUser | null> {
  if (!UUID_RE.test(id)) return null;
  const rows = rowsFrom(
    await runQuery(
      accessToken,
      project.ref,
      `select u.id, u.email,
              coalesce(
                nullif(u.raw_user_meta_data->>'full_name', ''),
                nullif(u.raw_user_meta_data->>'name', ''),
                nullif(u.raw_user_meta_data->>'user_name', ''),
                nullif(u.raw_user_meta_data->>'preferred_username', '')
              ) as name,
              u.raw_app_meta_data->>'provider' as provider,
              coalesce((
                select jsonb_agg(distinct i.provider)
                from auth.identities i
                where i.user_id = u.id
              ), '[]'::jsonb) as providers,
              u.email_confirmed_at, u.created_at, u.last_sign_in_at
       from auth.users u
       where u.id = ${sqlLiteral(id)}
       limit 1;`,
    ),
  );
  const row = rows[0];
  return row ? toAuthUser(row) : null;
}

export async function searchAuthUsersImpl(
  ref: string,
  query: string,
): Promise<SupabaseAuthUser[]> {
  const { project, accessToken } = await requireProjectAccess(ref);
  return searchAuthUsers(accessToken, project, query);
}

export async function createClientImpl(data: {
  ref: string;
  name: string;
  scopes: string[];
  subjectUserId: string;
}): Promise<{ clientId: string; clientSecret: string }> {
  const { user, project, accessToken } = await requireProjectAccess(data.ref);
  const name = normalizeName(data.name);
  const scopes = normalizeScopes(data.scopes);
  const subjectUserId = data.subjectUserId.trim();
  if (!subjectUserId) {
    throw new Error("Choose the Supabase user this client should act as.");
  }

  const subject = await getAuthUserById(accessToken, project, subjectUserId);
  if (!subject) {
    throw new Error("That Supabase user was not found in this project.");
  }

  const rows = await ownerQuery(
    accessToken,
    user,
    project,
    `select client_id, client_secret from public.patiom_create_client(${sqlLiteral(name)}, ${sqlArray(scopes)}, ${sqlNullableText(subject.email)}, ${sqlLiteral(subjectUserId)}::uuid);`,
  );
  const row = rows[0];
  if (!row) throw new Error("Patiom could not create the client.");
  return {
    clientId: String(row.client_id ?? ""),
    clientSecret: String(row.client_secret ?? ""),
  };
}

export async function rotateClientImpl(data: {
  ref: string;
  id: string;
}): Promise<{ clientId: string; clientSecret: string }> {
  const { user, project, accessToken } = await requireProjectAccess(data.ref);
  const id = assertClientId(data.id);

  const rows = await ownerQuery(
    accessToken,
    user,
    project,
    `select client_id, client_secret from public.patiom_rotate_client(${sqlLiteral(id)});`,
  );
  const row = rows[0];
  if (!row) throw new Error("Client not found or already revoked.");
  return {
    clientId: String(row.client_id ?? ""),
    clientSecret: String(row.client_secret ?? ""),
  };
}

export async function revokeClientImpl(data: {
  ref: string;
  id: string;
}): Promise<boolean> {
  const { user, project, accessToken } = await requireProjectAccess(data.ref);
  const id = assertClientId(data.id);

  const rows = await ownerQuery(
    accessToken,
    user,
    project,
    `select public.patiom_revoke_client(${sqlLiteral(id)}) as revoked;`,
  );
  return rows[0]?.revoked === true;
}
