import "@tanstack/react-start/server-only";
import schema0001 from "../../../../packages/schema/sql/0001_patiom.sql?raw";
import schema0002 from "../../../../packages/schema/sql/0002_owner_ids.sql?raw";
import schema0003 from "../../../../packages/schema/sql/0003_patiom_schema.sql?raw";
import schema0004 from "../../../../packages/schema/sql/0004_drop_zelko_aliases.sql?raw";
import schema0005 from "../../../../packages/schema/sql/0005_client_usage.sql?raw";
import {
  ensureOidcProvider,
  getPublishableKey,
  listManagedProjects,
  runQuery,
  type ManagedProject,
} from "./management.server";
import { portalEnv } from "./runtime.server";
import { decodeJwtPayload, requireSession } from "./session.server";
import type { ProjectDetail, ProjectRecord, ProjectSummary, SessionUser } from "./types";

const PROJECT_PREFIX = "project:";
const REF_RE = /^[a-z]{20}$/;

export function issuerFor(ref: string): string {
  return `https://${ref}.${portalEnv().ISSUER_BASE}`;
}

export function assertRef(ref: string): string {
  if (!REF_RE.test(ref)) throw new Error("Invalid Supabase project ref.");
  return ref;
}

export async function readProject(ref: string): Promise<ProjectRecord | null> {
  const raw = await portalEnv().PROJECTS.get(`${PROJECT_PREFIX}${ref}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ProjectRecord;
  } catch {
    return null;
  }
}

export async function putProject(project: ProjectRecord): Promise<void> {
  await portalEnv().PROJECTS.put(
    `${PROJECT_PREFIX}${project.ref}`,
    JSON.stringify(project),
  );
}

export async function listProjectRecords(): Promise<ProjectRecord[]> {
  const keys = await portalEnv().PROJECTS.list({ prefix: PROJECT_PREFIX });
  const rows = await Promise.all(keys.keys.map((key) => readProject(key.name.slice(PROJECT_PREFIX.length))));
  return rows.filter((row): row is ProjectRecord => row !== null);
}

/**
 * Loads a project and enforces ownership. Unclaimed records (the original POC
 * project) are adopted by the first signed-in owner.
 */
export async function requireOwnedProject(
  ref: string,
  user: SessionUser,
  managedRefs?: Set<string>,
): Promise<ProjectRecord> {
  assertRef(ref);
  const project = await readProject(ref);
  if (!project) throw new Error("Project not found.");
  if (project.ownerId && project.ownerId !== user.id) {
    throw new Error("Project not found.");
  }
  if (!project.ownerId) {
    // The original POC record predates ownership. Claim it only after
    // confirming the signed-in Supabase account can see the project.
    if (!managedRefs?.has(ref)) throw new Error("Project not found.");
    project.ownerId = user.id;
    project.ownerEmail = user.email ?? undefined;
    await putProject(project);
  }
  return project;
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
  const [managed, records] = await Promise.all([
    listManagedProjects(session.accessToken),
    listProjectRecords(),
  ]);
  const byRef = new Map(managed.map((project) => [project.ref, project]));
  const result: ProjectSummary[] = [];

  for (const project of managed) {
    const record = records.find((row) => row.ref === project.ref);
    if (record && record.ownerId && record.ownerId !== session.user.id) continue;
    result.push({
      ref: project.ref,
      name: project.name,
      region: project.region,
      status: record?.status ?? project.status.toLowerCase(),
      registered: Boolean(record),
      issuer: issuerFor(project.ref),
      owner: record?.ownerId === session.user.id,
      clientCount: 0,
      revokedCount: 0,
      tokens7d: 0,
      activeClients7d: 0,
    });
  }

  for (const record of records) {
    if (byRef.has(record.ref)) continue;
    if (record.ownerId && record.ownerId !== session.user.id) continue;
    result.push(toSummary(record, undefined, session.user));
  }

  const { getProjectMetricsForSession } = await import("./clients.server");
  const recordsByRef = new Map(records.map((record) => [record.ref, record]));
  await Promise.all(
    result
      .filter((project) => project.registered)
      .map(async (project) => {
        const record = recordsByRef.get(project.ref);
        if (!record) return;
        try {
          Object.assign(project, await getProjectMetricsForSession(session, record));
        } catch {
          // Leave zeroed metrics if the project is not ready yet.
        }
      }),
  );

  return result.sort((a, b) => {
    if (a.registered !== b.registered) return a.registered ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

async function registerProject(
  ref: string,
  publishableKey: string,
  session: Awaited<ReturnType<typeof requireSession>>,
  issuer: string,
): Promise<ProjectRecord> {
  const existing = await readProject(ref);
  const project: ProjectRecord = {
    ref,
    supabaseUrl: `https://${ref}.supabase.co`,
    publishableKey,
    issuerBase: portalEnv().ISSUER_BASE,
    status: "ready",
    createdAt: existing?.createdAt ?? new Date().toISOString(),
    ownerId: existing?.ownerId ?? session.user.id,
    ownerEmail: existing?.ownerEmail ?? session.user.email ?? undefined,
    oidcIssuer: issuer,
    onboardedAt: new Date().toISOString(),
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

  const managed = await listManagedProjects(session.accessToken);
  const project = managed.find((row) => row.ref === ref);
  if (!project) throw new Error("That project is not available to this Supabase account.");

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
    session.accessToken,
    ref,
    `${schema0003}\n\n${schema0001}\n\n${schema0002}\n\n${schema0004}\n\n${schema0005}`,
  );
  const oidc = await ensureOidcProvider(session.accessToken, ref, issuer);
  const publishableKey = await getPublishableKey(session.accessToken, ref);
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

  await registerProject(ref, publishableKey, session, issuer);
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

  const managed = await listManagedProjects(session.accessToken);
  if (!managed.some((row) => row.ref === data.ref)) {
    throw new Error("That project is not available to this Supabase account.");
  }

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
  await registerProject(data.ref, publishableKey, session, issuer);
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
  const session = await requireSession();
  const managed = await listManagedProjects(session.accessToken);
  const project = await requireOwnedProject(
    ref,
    session.user,
    new Set(managed.map((row) => row.ref)),
  );
  const managedProject = managed.find((row) => row.ref === ref);

  const {
    adoptLegacyClients,
    emptyTokenStats,
    getTokenStatsForProject,
    listClientsForProject,
  } = await import("./clients.server");
  await adoptLegacyClients(session, project).catch(() => undefined);
  const [clients, stats, stats7] = await Promise.all([
    listClientsForProject(session, project),
    getTokenStatsForProject(session, project, 30).catch(() => emptyTokenStats),
    getTokenStatsForProject(session, project, 7).catch(() => emptyTokenStats),
  ]);
  const activeClients = clients.filter((client) => !client.revokedAt);

  return {
    ref: project.ref,
    name: managedProject?.name ?? project.ref,
    region: managedProject?.region ?? "",
    status: project.status,
    registered: true,
    issuer: issuerFor(project.ref),
    owner: project.ownerId === session.user.id,
    supabaseUrl: project.supabaseUrl,
    publishableKey: project.publishableKey,
    createdAt: project.createdAt,
    oidcIssuer: project.oidcIssuer ?? issuerFor(project.ref),
    clients,
    stats,
    clientCount: activeClients.length,
    revokedCount: clients.length - activeClients.length,
    tokens7d: stats7.total,
    activeClients7d: stats7.activeClients,
  };
}
