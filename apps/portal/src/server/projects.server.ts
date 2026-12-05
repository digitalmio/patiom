import "@tanstack/react-start/server-only";
import schema0001 from "../../../../packages/schema/sql/0001_patiom.sql?raw";
import schema0002 from "../../../../packages/schema/sql/0002_owner_ids.sql?raw";
import schema0003 from "../../../../packages/schema/sql/0003_patiom_schema.sql?raw";
import schema0004 from "../../../../packages/schema/sql/0004_drop_zelko_aliases.sql?raw";
import schema0005 from "../../../../packages/schema/sql/0005_client_usage.sql?raw";
import schema0006 from "../../../../packages/schema/sql/0006_audit_events.sql?raw";
import schema0007 from "../../../../packages/schema/sql/0007_client_subject_user.sql?raw";
import {
  ensureOidcProvider,
  getPublishableKey,
  runQuery,
  type ManagedProject,
} from "./management.server";
import {
  connectionAccessToken,
  findConnectionForProject,
  getOwnedConnection,
  listConnections,
  listManagedProjectsForConnections,
} from "./connections.server";
import { listProjectRecords, putProject, readProjectFresh } from "./control.server";
import { portalEnv } from "./runtime.server";
import { decodeJwtPayload, requireSession } from "./session.server";
import type {
  ConnectionSummary,
  ProjectDetail,
  ProjectRecord,
  ProjectSummary,
  SessionUser,
} from "./types";

const REF_RE = /^[a-z]{20}$/;

export function issuerFor(ref: string): string {
  return `https://${ref}.${portalEnv().ISSUER_BASE}`;
}

export function assertRef(ref: string): string {
  if (!REF_RE.test(ref)) throw new Error("Invalid Supabase project ref.");
  return ref;
}

export interface ProjectAccess {
  user: SessionUser;
  project: ProjectRecord;
  accessToken: string;
}

/**
 * Loads a project and enforces ownership. Projects are linked to a Supabase
 * Management connection, so access also depends on that connection being
 * owned by the signed-in Patiom user.
 */
export async function requireOwnedProject(
  ref: string,
  user: SessionUser,
): Promise<ProjectRecord> {
  assertRef(ref);
  const project = await readProjectFresh(ref);
  if (!project) throw new Error("Project not found.");
  if (project.ownerId && project.ownerId !== user.id) {
    throw new Error("Project not found.");
  }
  if (!project.ownerId) throw new Error("Project not found.");
  return project;
}

export async function requireProjectAccess(ref: string): Promise<ProjectAccess> {
  const session = await requireSession();
  const project = await requireOwnedProject(ref, session.user);
  if (!project.connectionId) {
    throw new Error("Reconnect Supabase before managing this project.");
  }
  const connection = await getOwnedConnection(project.connectionId, session.user.id);
  const accessToken = await connectionAccessToken(connection);
  return { user: session.user, project, accessToken };
}

export function toSummary(
  project: ProjectRecord,
  managed: ManagedProject | undefined,
  user: SessionUser,
): ProjectSummary {
  return {
    ref: project.ref,
    name: managed?.name ?? project.ref,
    region: managed?.region ?? "",
    status: project.status,
    registered: true,
    issuer: issuerFor(project.ref),
    owner: project.ownerId === user.id,
    clientCount: 0,
    revokedCount: 0,
    tokens7d: 0,
    activeClients7d: 0,
  };
}

export async function getProjectsImpl(): Promise<ProjectSummary[]> {
  const session = await requireSession();
  const connections = await listConnections(session.user.id);
  const [managed, records] = await Promise.all([
    listManagedProjectsForConnections(connections),
    listProjectRecords(),
  ]);

  const managedByRef = new Map(managed.map((row) => [row.project.ref, row]));
  const recordsByRef = new Map(records.map((record) => [record.ref, record]));
  const result: ProjectSummary[] = [];

  for (const row of managed) {
    let record = recordsByRef.get(row.project.ref);
    if (
      record?.legacyOwnerId &&
      (record.ownerId === record.legacyOwnerId ||
        !record.ownerId ||
        !record.connectionId)
    ) {
      record = {
        ...record,
        ownerId: session.user.id,
        ownerEmail: record.ownerEmail ?? session.user.email ?? undefined,
        connectionId: row.connection.id,
      };
      await putProject(record);
      recordsByRef.set(record.ref, record);
    }

    if (record && record.ownerId && record.ownerId !== session.user.id) continue;
    result.push({
      ref: row.project.ref,
      name: row.project.name,
      region: row.project.region,
      status: record?.status ?? row.project.status.toLowerCase(),
      registered: Boolean(record),
      issuer: issuerFor(row.project.ref),
      owner: record?.ownerId === session.user.id,
      clientCount: 0,
      revokedCount: 0,
      tokens7d: 0,
      activeClients7d: 0,
    });
  }

  for (const record of records) {
    if (managedByRef.has(record.ref)) continue;
    if (record.ownerId !== session.user.id) continue;
    result.push(toSummary(record, undefined, session.user));
  }

  const { getProjectMetricsForSession } = await import("./clients.server");
  await Promise.all(
    result
      .filter((project) => project.registered)
      .map(async (project) => {
        const row = managedByRef.get(project.ref);
        const record = recordsByRef.get(project.ref);
        if (!row || !record) return;
        try {
          const accessToken = await connectionAccessToken(row.connection);
          Object.assign(
            project,
            await getProjectMetricsForSession(accessToken, session.user, record),
          );
        } catch {
          // Leave zeroed metrics if the connection or project is not ready.
        }
      }),
  );

  return result.sort((a, b) => {
    if (a.registered !== b.registered) return a.registered ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export async function getConnectionsImpl(): Promise<ConnectionSummary[]> {
  const session = await requireSession();
  const { listConnectionSummaries } = await import("./connections.server");
  return listConnectionSummaries(session.user.id);
}

async function registerProject(
  ref: string,
  publishableKey: string,
  user: SessionUser,
  issuer: string,
  connectionId: string,
): Promise<ProjectRecord> {
  const existing = await readProjectFresh(ref);
  const project: ProjectRecord = {
    ref,
    supabaseUrl: `https://${ref}.supabase.co`,
    publishableKey,
    issuerBase: portalEnv().ISSUER_BASE,
    status: "ready",
    createdAt: existing?.createdAt ?? new Date().toISOString(),
    ownerId: existing?.ownerId ?? user.id,
    ownerEmail: existing?.ownerEmail ?? user.email ?? undefined,
    oidcIssuer: issuer,
    onboardedAt: new Date().toISOString(),
    accessTokenTtlSeconds: existing?.accessTokenTtlSeconds ?? 900,
    connectionId,
  };
  await putProject(project);
  return project;
}

function normalizePublishableKey(value: unknown): string {
  const key = String(value ?? "").trim();
  if (!key) throw new Error("Paste the publishable key.");
  if (key.startsWith("sb_secret_")) {
    throw new Error("That is a secret key. Use the publishable key, never the secret key.");
  }
  if (!/^(sb_publishable_|eyJ)/.test(key)) {
    throw new Error("That does not look like a Supabase publishable key.");
  }
  if (key.length > 4096) throw new Error("That key is too long.");
  if (key.startsWith("eyJ")) {
    const claims = decodeJwtPayload(key);
    if (claims?.role === "service_role") {
      throw new Error("That is a service-role key. Use the publishable key.");
    }
  }
  return key;
}

export async function onboardProjectImpl(ref: string): Promise<{
  ref: string;
  issuer: string;
  publishableKey: string | null;
  needsPublishableKey: boolean;
  oidc: "present" | "created";
}> {
  const session = await requireSession();
  assertRef(ref);

  const { connection } = await findConnectionForProject(session.user.id, ref);
  const accessToken = await connectionAccessToken(connection);

  const issuer = issuerFor(ref);
  const discovery = await fetch(`${issuer}/.well-known/openid-configuration`, {
    headers: { accept: "application/json" },
  });
  if (!discovery.ok) {
    throw new Error(
      `The issuer is not reachable yet (${discovery.status}). Confirm ${issuer} resolves before onboarding.`,
    );
  }

  await runQuery(
    accessToken,
    ref,
    `${schema0003}\n\n${schema0001}\n\n${schema0002}\n\n${schema0004}\n\n${schema0005}\n\n${schema0006}\n\n${schema0007}`,
  );
  const oidc = await ensureOidcProvider(accessToken, ref, issuer);
  const publishableKey = await getPublishableKey(accessToken, ref);
  if (!publishableKey) {
    // The OAuth app may not have secrets:read. Schema and OIDC are installed;
    // ask the owner to paste the publishable key instead of blocking setup.
    return {
      ref,
      issuer,
      publishableKey: null,
      needsPublishableKey: true,
      oidc,
    };
  }

  await registerProject(ref, publishableKey, session.user, issuer, connection.id);
  return {
    ref,
    issuer,
    publishableKey,
    needsPublishableKey: false,
    oidc,
  };
}

export async function completeOnboardingImpl(data: {
  ref: string;
  publishableKey: string;
}): Promise<{ ref: string; issuer: string; publishableKey: string }> {
  const session = await requireSession();
  assertRef(data.ref);

  const { connection } = await findConnectionForProject(session.user.id, data.ref);

  const publishableKey = normalizePublishableKey(data.publishableKey);
  const supabaseUrl = `https://${data.ref}.supabase.co`;
  const check = await fetch(`${supabaseUrl}/rest/v1/rpc/patiom_verify_client`, {
    method: "POST",
    headers: {
      apikey: publishableKey,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      p_client_id: "patiom-key-check",
      p_client_secret: "patiom-key-check",
    }),
  });
  if (check.status === 401 || check.status === 403) {
    throw new Error("Supabase rejected that key. Use the publishable key, not the secret key.");
  }
  if (!check.ok) {
    throw new Error(`Supabase returned ${check.status} while validating the key.`);
  }

  const issuer = issuerFor(data.ref);
  await registerProject(data.ref, publishableKey, session.user, issuer, connection.id);
  return { ref: data.ref, issuer, publishableKey };
}

export async function checkIssuerImpl(ref: string): Promise<{
  ok: boolean;
  discoveryStatus: number;
  jwksStatus: number;
  latencyMs: number;
  issuer: string;
  jwksUri: string | null;
}> {
  const session = await requireSession();
  await requireOwnedProject(ref, session.user);
  const issuer = issuerFor(ref);
  const started = Date.now();
  const [discovery, jwks] = await Promise.all([
    fetch(`${issuer}/.well-known/openid-configuration`, { headers: { accept: "application/json" } }),
    fetch(`${issuer}/.well-known/jwks.json`, { headers: { accept: "application/json" } }),
  ]);
  const latencyMs = Date.now() - started;
  let jwksUri: string | null = null;
  if (discovery.ok) {
    const body = (await discovery.json().catch(() => null)) as { jwks_uri?: string } | null;
    jwksUri = body?.jwks_uri ?? null;
  }
  return {
    ok: discovery.ok && jwks.ok,
    discoveryStatus: discovery.status,
    jwksStatus: jwks.status,
    latencyMs,
    issuer,
    jwksUri,
  };
}

export async function getProjectImpl(ref: string): Promise<ProjectDetail> {
  const { user, project, accessToken } = await requireProjectAccess(ref);

  const managed = await listManagedProjectsForConnections(
    await listConnections(user.id),
  ).catch(() => []);
  const managedProject = managed.find((row) => row.project.ref === ref)?.project;

  const {
    adoptLegacyClients,
    emptyTokenStats,
    getTokenStatsForProject,
    listClientsForProject,
  } = await import("./clients.server");
  await adoptLegacyClients(accessToken, user, project).catch(() => undefined);
  const [clients, stats, stats7] = await Promise.all([
    listClientsForProject(accessToken, user, project),
    getTokenStatsForProject(accessToken, user, project, 30).catch(() => emptyTokenStats),
    getTokenStatsForProject(accessToken, user, project, 7).catch(() => emptyTokenStats),
  ]);
  const activeClients = clients.filter((client) => !client.revokedAt);

  return {
    ref: project.ref,
    name: managedProject?.name ?? project.ref,
    region: managedProject?.region ?? "",
    status: project.status,
    registered: true,
    issuer: issuerFor(project.ref),
    owner: project.ownerId === user.id,
    supabaseUrl: project.supabaseUrl,
    publishableKey: project.publishableKey,
    createdAt: project.createdAt,
    oidcIssuer: project.oidcIssuer ?? issuerFor(project.ref),
    accessTokenTtlSeconds: project.accessTokenTtlSeconds,
    clients,
    stats,
    clientCount: activeClients.length,
    revokedCount: clients.length - activeClients.length,
    tokens7d: stats7.total,
    activeClients7d: stats7.activeClients,
  };
}
