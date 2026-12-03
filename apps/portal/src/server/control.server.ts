import "@tanstack/react-start/server-only";
import { portalEnv } from "./runtime.server";
import type { ProjectRecord } from "./types";

interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
}

interface ProjectRow {
  ref: string;
  owner_id: string | null;
  supabase_url: string;
  publishable_key: string;
  issuer_base: string;
  status: string;
  created_at: string;
  owner_email: string | null;
  oidc_issuer: string | null;
  onboarded_at: string | null;
  legacy_owner_id: string | null;
  access_token_ttl_seconds: number | null;
  connection_id: string | null;
}

const SELECT_COLUMNS = `
  ref, owner_id, supabase_url, publishable_key, issuer_base, status, created_at,
  owner_email, oidc_issuer, onboarded_at, legacy_owner_id, access_token_ttl_seconds,
  connection_id
`;

const CACHE_TTL_SECONDS = 60;

export function normalizeAccessTokenTtl(value: unknown): number {
  const ttl = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(ttl) || ttl < 60 || ttl > 3600) return 900;
  return ttl;
}

function rowToProject(row: ProjectRow): ProjectRecord {
  return {
    ref: row.ref,
    supabaseUrl: row.supabase_url,
    publishableKey: row.publishable_key,
    issuerBase: row.issuer_base,
    status: row.status === "pending" ? "pending" : "ready",
    createdAt: row.created_at,
    accessTokenTtlSeconds: normalizeAccessTokenTtl(row.access_token_ttl_seconds),
    ...(row.owner_id ? { ownerId: row.owner_id } : {}),
    ...(row.owner_email ? { ownerEmail: row.owner_email } : {}),
    ...(row.oidc_issuer ? { oidcIssuer: row.oidc_issuer } : {}),
    ...(row.onboarded_at ? { onboardedAt: row.onboarded_at } : {}),
    ...(row.legacy_owner_id ? { legacyOwnerId: row.legacy_owner_id } : {}),
    ...(row.connection_id ? { connectionId: row.connection_id } : {}),
  };
}

function db(): D1DatabaseLike {
  const value = portalEnv().CONTROL_DB as D1DatabaseLike | undefined;
  if (!value) throw new Error("CONTROL_DB binding is missing");
  return value;
}

function cacheKey(ref: string): string {
  return `project:${ref}`;
}

function normalizeCached(project: ProjectRecord): ProjectRecord {
  return {
    ...project,
    accessTokenTtlSeconds: normalizeAccessTokenTtl(project.accessTokenTtlSeconds),
  };
}

async function readProjectFromDb(ref: string): Promise<ProjectRecord | null> {
  const row = await db()
    .prepare(`select ${SELECT_COLUMNS} from projects where ref = ?1`)
    .bind(ref)
    .first<ProjectRow>();
  return row ? rowToProject(row) : null;
}

async function cacheProject(project: ProjectRecord): Promise<void> {
  await portalEnv()
    .PROJECTS.put(cacheKey(project.ref), JSON.stringify(project), {
      expirationTtl: CACHE_TTL_SECONDS,
    })
    .catch(() => undefined);
}

/**
 * Reads a project straight from D1 and refreshes the cache. Ownership changes
 * (claiming a pre-auth project) must never be decided from a stale KV entry.
 */
export async function readProjectFresh(ref: string): Promise<ProjectRecord | null> {
  const project = await readProjectFromDb(ref);
  if (project) await cacheProject(project);
  return project;
}

export async function readProject(ref: string): Promise<ProjectRecord | null> {
  const env = portalEnv();
  const cached = await env.PROJECTS.get(cacheKey(ref));
  if (cached) {
    try {
      return normalizeCached(JSON.parse(cached) as ProjectRecord);
    } catch {
      // Fall through to D1.
    }
  }

  return readProjectFresh(ref);
}

export async function putProject(project: ProjectRecord): Promise<void> {
  if (!project.ownerId) throw new Error("project owner id is required");
  const env = portalEnv();
  const ttl = normalizeAccessTokenTtl(project.accessTokenTtlSeconds);
  const normalized: ProjectRecord = { ...project, accessTokenTtlSeconds: ttl };

  await db()
    .prepare(
      `insert into projects (
        ref, owner_id, supabase_url, publishable_key, issuer_base, status,
        created_at, owner_email, oidc_issuer, onboarded_at, legacy_owner_id,
        access_token_ttl_seconds, connection_id
      ) values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
      on conflict(ref) do update set
        owner_id = excluded.owner_id,
        supabase_url = excluded.supabase_url,
        publishable_key = excluded.publishable_key,
        issuer_base = excluded.issuer_base,
        status = excluded.status,
        owner_email = excluded.owner_email,
        oidc_issuer = excluded.oidc_issuer,
        onboarded_at = excluded.onboarded_at,
        legacy_owner_id = excluded.legacy_owner_id,
        access_token_ttl_seconds = excluded.access_token_ttl_seconds,
        connection_id = excluded.connection_id`,
    )
    .bind(
      normalized.ref,
      normalized.ownerId,
      normalized.supabaseUrl,
      normalized.publishableKey,
      normalized.issuerBase,
      normalized.status,
      normalized.createdAt,
      normalized.ownerEmail ?? null,
      normalized.oidcIssuer ?? null,
      normalized.onboardedAt ?? null,
      normalized.legacyOwnerId ?? null,
      normalized.accessTokenTtlSeconds,
      normalized.connectionId ?? null,
    )
    .run();

  await env.PROJECTS.put(cacheKey(normalized.ref), JSON.stringify(normalized), {
    expirationTtl: CACHE_TTL_SECONDS,
  }).catch(() => undefined);
}

export async function listProjectRecords(): Promise<ProjectRecord[]> {
  const result = await db()
    .prepare(`select ${SELECT_COLUMNS} from projects order by created_at desc`)
    .all<ProjectRow>();
  return result.results.map(rowToProject);
}

export async function recordControlEvent(event: {
  ownerId?: string;
  projectRef?: string;
  event: string;
  actor?: string;
  clientId?: string;
  detail?: unknown;
}): Promise<void> {
  await db()
    .prepare(
      `insert into events (owner_id, project_ref, event, actor, client_id, detail, created_at)
       values (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
    )
    .bind(
      event.ownerId ?? null,
      event.projectRef ?? null,
      event.event,
      event.actor ?? null,
      event.clientId ?? null,
      event.detail === undefined ? null : JSON.stringify(event.detail),
      new Date().toISOString(),
    )
    .run()
    .catch(() => undefined);
}
