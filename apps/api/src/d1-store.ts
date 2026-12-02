import type { KvNamespaceLike } from "./kv-store";
import type { ProjectRecord, Store } from "./types";

/** Minimal D1 surface so this file stays testable without Workers types. */
export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

export interface D1DatabaseLike {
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
}

const SELECT_COLUMNS = `
  ref, owner_id, supabase_url, publishable_key, issuer_base, status, created_at,
  owner_email, oidc_issuer, onboarded_at, legacy_owner_id, access_token_ttl_seconds
`;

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
    ...(row.owner_id ? { ownerId: row.owner_id } : {}),
    ...(row.owner_email ? { ownerEmail: row.owner_email } : {}),
    ...(row.oidc_issuer ? { oidcIssuer: row.oidc_issuer } : {}),
    ...(row.onboarded_at ? { onboardedAt: row.onboarded_at } : {}),
    ...(row.legacy_owner_id ? { legacyOwnerId: row.legacy_owner_id } : {}),
    accessTokenTtlSeconds: normalizeAccessTokenTtl(row.access_token_ttl_seconds),
  };
}

/**
 * D1 is the source of truth. The KV namespace is only a short-lived read cache
 * for the token endpoint, so a TTL change propagates within the cache window.
 */
export class D1Store implements Store {
  constructor(
    private readonly db: D1DatabaseLike,
    private readonly cache?: KvNamespaceLike,
    private readonly cacheTtlSeconds = 60,
  ) {}

  private async cacheKey(ref: string): Promise<string> {
    return `project:${ref}`;
  }

  async getProject(ref: string): Promise<ProjectRecord | null> {
    const key = await this.cacheKey(ref);
    if (this.cache) {
      const cached = await this.cache.get(key);
      if (cached) {
        try {
          return JSON.parse(cached) as ProjectRecord;
        } catch {
          // Fall through to D1.
        }
      }
    }

    const row = await this.db
      .prepare(`select ${SELECT_COLUMNS} from projects where ref = ?1`)
      .bind(ref)
      .first<ProjectRow>();
    if (!row) return null;

    const project = rowToProject(row);
    if (this.cache) {
      await this.cache
        .put(key, JSON.stringify(project), { expirationTtl: this.cacheTtlSeconds })
        .catch(() => undefined);
    }
    return project;
  }

  async putProject(project: ProjectRecord): Promise<void> {
    if (!project.ownerId) throw new Error("project owner id is required");
    const ttl = normalizeAccessTokenTtl(project.accessTokenTtlSeconds);

    await this.db
      .prepare(
        `insert into projects (
          ref, owner_id, supabase_url, publishable_key, issuer_base, status,
          created_at, owner_email, oidc_issuer, onboarded_at, legacy_owner_id,
          access_token_ttl_seconds
        ) values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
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
          access_token_ttl_seconds = excluded.access_token_ttl_seconds`,
      )
      .bind(
        project.ref,
        project.ownerId,
        project.supabaseUrl,
        project.publishableKey,
        project.issuerBase,
        project.status,
        project.createdAt,
        project.ownerEmail ?? null,
        project.oidcIssuer ?? null,
        project.onboardedAt ?? null,
        project.legacyOwnerId ?? null,
        ttl,
      )
      .run();

    if (this.cache) {
      const key = await this.cacheKey(project.ref);
      await this.cache
        .put(
          key,
          JSON.stringify({ ...project, accessTokenTtlSeconds: ttl }),
          { expirationTtl: this.cacheTtlSeconds },
        )
        .catch(() => undefined);
    }
  }

  async listProjects(): Promise<ProjectRecord[]> {
    const result = await this.db
      .prepare(`select ${SELECT_COLUMNS} from projects order by created_at desc`)
      .all<ProjectRow>();
    return result.results.map(rowToProject);
  }
}
