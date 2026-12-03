import "@tanstack/react-start/server-only";
import { portalEnv } from "./runtime.server";
import {
  listManagedOrganizations,
  listManagedProjects,
  type ManagedOrganization,
  type ManagedProject,
} from "./management.server";
import { putProject, readProjectFresh } from "./control.server";
import type {
  ConnectionRecord,
  ConnectionSummary,
  SessionUser,
} from "./types";

const OAUTH_TOKEN_URL = "https://api.supabase.com/v1/oauth/token";

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
}

interface ConnectionRow {
  id: string;
  owner_id: string;
  org_slug: string;
  access_token: string;
  refresh_token: string;
  access_expires_at: string;
  scopes: string | null;
  created_at: string;
  updated_at: string;
}

function db() {
  return portalEnv().CONTROL_DB;
}

function basicAuth(): string {
  const env = portalEnv();
  return btoa(`${env.SUPABASE_OAUTH_CLIENT_ID}:${env.SUPABASE_OAUTH_CLIENT_SECRET}`);
}

function rowToConnection(row: ConnectionRow): ConnectionRecord {
  return {
    id: row.id,
    ownerId: row.owner_id,
    orgSlug: row.org_slug,
    accessToken: row.access_token,
    refreshToken: row.refresh_token,
    accessExpiresAt: Date.parse(row.access_expires_at),
    scopes: row.scopes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listConnections(ownerId: string): Promise<ConnectionRecord[]> {
  const result = await db()
    .prepare(
      `select id, owner_id, org_slug, access_token, refresh_token,
              access_expires_at, scopes, created_at, updated_at
       from connections where owner_id = ?1 order by created_at asc`,
    )
    .bind(ownerId)
    .all<ConnectionRow>();
  return result.results.map(rowToConnection);
}

export async function listConnectionSummaries(
  ownerId: string,
): Promise<ConnectionSummary[]> {
  const connections = await listConnections(ownerId);
  return connections.map((connection) => ({
    id: connection.id,
    orgSlug: connection.orgSlug,
    createdAt: connection.createdAt,
  }));
}

export async function getConnection(id: string): Promise<ConnectionRecord | null> {
  const row = await db()
    .prepare(
      `select id, owner_id, org_slug, access_token, refresh_token,
              access_expires_at, scopes, created_at, updated_at
       from connections where id = ?1`,
    )
    .bind(id)
    .first<ConnectionRow>();
  return row ? rowToConnection(row) : null;
}

export async function getOwnedConnection(
  id: string,
  ownerId: string,
): Promise<ConnectionRecord> {
  const connection = await getConnection(id);
  if (!connection || connection.ownerId !== ownerId) {
    throw new Error("That Supabase connection is not available. Connect it again.");
  }
  return connection;
}

export async function deleteConnection(id: string, ownerId: string): Promise<void> {
  await db()
    .prepare(`delete from connections where id = ?1 and owner_id = ?2`)
    .bind(id, ownerId)
    .run();
}

export async function exchangeManagementCode(
  code: string,
  redirectUri: string,
  codeVerifier: string,
): Promise<TokenResponse | null> {
  const response = await fetch(OAUTH_TOKEN_URL, {
    method: "POST",
    headers: {
      authorization: `Basic ${basicAuth()}`,
      "content-type": "application/x-www-form-urlencoded",
      accept: "application/json",
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
    }),
  });
  if (!response.ok) return null;
  return (await response.json()) as TokenResponse;
}

async function refreshManagementToken(
  refreshToken: string,
): Promise<TokenResponse | null> {
  const response = await fetch(OAUTH_TOKEN_URL, {
    method: "POST",
    headers: {
      authorization: `Basic ${basicAuth()}`,
      "content-type": "application/x-www-form-urlencoded",
      accept: "application/json",
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  });
  if (!response.ok) return null;
  return (await response.json()) as TokenResponse;
}

/**
 * Returns a usable Management API token, refreshing it when needed and
 * persisting the rotated refresh token.
 */
export async function connectionAccessToken(
  connection: ConnectionRecord,
): Promise<string> {
  if (connection.accessExpiresAt > Date.now() + 60_000) return connection.accessToken;

  const refreshed = await refreshManagementToken(connection.refreshToken);
  if (!refreshed?.access_token) {
    // Another request may have refreshed first. Use its result instead of
    // signing the user out on a rotated-token race.
    const latest = await getConnection(connection.id);
    if (latest && latest.accessToken !== connection.accessToken) {
      if (latest.accessExpiresAt > Date.now()) {
        connection.accessToken = latest.accessToken;
        connection.refreshToken = latest.refreshToken;
        connection.accessExpiresAt = latest.accessExpiresAt;
        return latest.accessToken;
      }
    }
    throw new Error(
      "Your Supabase connection expired. Reconnect Supabase to keep managing this project.",
    );
  }

  const updatedAt = new Date().toISOString();
  const accessExpiresAt = Date.now() + (refreshed.expires_in ?? 3600) * 1000;
  const accessExpiresAtIso = new Date(accessExpiresAt).toISOString();

  connection.accessToken = refreshed.access_token;
  connection.refreshToken = refreshed.refresh_token ?? connection.refreshToken;
  connection.accessExpiresAt = accessExpiresAt;
  connection.updatedAt = updatedAt;

  await db()
    .prepare(
      `update connections
       set access_token = ?1, refresh_token = ?2, access_expires_at = ?3, updated_at = ?4
       where id = ?5`,
    )
    .bind(
      connection.accessToken,
      connection.refreshToken,
      accessExpiresAtIso,
      updatedAt,
      connection.id,
    )
    .run();

  return connection.accessToken;
}

export async function upsertConnection(data: {
  ownerId: string;
  orgSlug: string;
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  scopes?: string | null;
}): Promise<ConnectionRecord> {
  const now = new Date().toISOString();
  const accessExpiresAt = new Date(Date.now() + data.expiresIn * 1000).toISOString();

  const existing = await db()
    .prepare(
      `select id from connections where owner_id = ?1 and org_slug = ?2`,
    )
    .bind(data.ownerId, data.orgSlug)
    .first<{ id: string }>();

  if (existing) {
    await db()
      .prepare(
        `update connections
         set access_token = ?1, refresh_token = ?2, access_expires_at = ?3,
             scopes = ?4, updated_at = ?5
         where id = ?6`,
      )
      .bind(
        data.accessToken,
        data.refreshToken,
        accessExpiresAt,
        data.scopes ?? null,
        now,
        existing.id,
      )
      .run();
    const connection = await getConnection(existing.id);
    if (!connection) throw new Error("Could not save the Supabase connection.");
    return connection;
  }

  const id = crypto.randomUUID();
  await db()
    .prepare(
      `insert into connections (
         id, owner_id, org_slug, access_token, refresh_token, access_expires_at,
         scopes, created_at, updated_at
       ) values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
    )
    .bind(
      id,
      data.ownerId,
      data.orgSlug,
      data.accessToken,
      data.refreshToken,
      accessExpiresAt,
      data.scopes ?? null,
      now,
      now,
    )
    .run();

  const connection = await getConnection(id);
  if (!connection) throw new Error("Could not save the Supabase connection.");
  return connection;
}

export async function organizationForToken(
  accessToken: string,
): Promise<ManagedOrganization> {
  // The OAuth grant is scoped to the organization the user approved. Derive
  // the slug from the projects the token can actually see, so a token that
  // also lists other organizations cannot link the wrong one.
  const projects = await listManagedProjects(accessToken).catch(() => []);
  const slug =
    projects.find((project) => project.organization_slug)?.organization_slug ??
    projects.find((project) => project.organization_id)?.organization_id;
  if (slug) return { id: slug, slug, name: slug };

  const organizations = await listManagedOrganizations(accessToken).catch(() => []);
  const organization = organizations[0];
  if (organization?.slug) return organization;

  throw new Error(
    "Could not identify the Supabase organization. Pick an organization that has at least one project, then try again.",
  );
}

export interface ManagedProjectWithConnection {
  project: ManagedProject;
  connection: ConnectionRecord;
}

export async function listManagedProjectsForConnections(
  connections: ConnectionRecord[],
): Promise<ManagedProjectWithConnection[]> {
  const groups = await Promise.all(
    connections.map(async (connection) => {
      try {
        const token = await connectionAccessToken(connection);
        const projects = await listManagedProjects(token);
        return projects.map((project) => ({ project, connection }));
      } catch (error) {
        // A revoked connection should not hide the rest of the account.
        console.error(
          JSON.stringify({
            event: "connection_projects_failed",
            connectionId: connection.id,
            orgSlug: connection.orgSlug,
            message: error instanceof Error ? error.message : String(error),
          }),
        );
        return [] as ManagedProjectWithConnection[];
      }
    }),
  );

  const seen = new Set<string>();
  const result: ManagedProjectWithConnection[] = [];
  for (const row of groups.flat()) {
    if (seen.has(row.project.ref)) continue;
    seen.add(row.project.ref);
    result.push(row);
  }
  return result;
}

export async function findConnectionForProject(
  userId: string,
  ref: string,
): Promise<ManagedProjectWithConnection> {
  const connections = await listConnections(userId);
  const record = await readProjectFresh(ref);

  const ordered = record?.connectionId
    ? [
        ...connections.filter((connection) => connection.id === record.connectionId),
        ...connections.filter((connection) => connection.id !== record.connectionId),
      ]
    : connections;

  for (const connection of ordered) {
    try {
      const token = await connectionAccessToken(connection);
      const projects = await listManagedProjects(token);
      const project = projects.find((row) => row.ref === ref);
      if (project) return { project, connection };
    } catch {
      // Try the next connection.
    }
  }

  throw new Error("That project is not available to your Supabase connections.");
}

/**
 * Adopts projects that predate Patiom's own login. Only records explicitly
 * marked legacy (or unowned) are claimed, so a second user in the same
 * Supabase organization cannot take over a project that is already linked to
 * another Patiom user.
 */
export async function claimProjectsForConnection(
  user: SessionUser,
  connection: ConnectionRecord,
): Promise<void> {
  const token = await connectionAccessToken(connection);
  const managed = await listManagedProjects(token);

  for (const project of managed) {
    const record = await readProjectFresh(project.ref);
    if (!record) continue;

    if (record.ownerId === user.id) {
      if (record.connectionId === connection.id) continue;
      record.connectionId = connection.id;
      await putProject(record);
      continue;
    }

    if (record.ownerId && !record.legacyOwnerId) continue;

    record.ownerId = user.id;
    record.ownerEmail = user.email ?? undefined;
    record.connectionId = connection.id;
    await putProject(record);
  }
}
