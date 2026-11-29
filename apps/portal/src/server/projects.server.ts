import "@tanstack/react-start/server-only";
import schema0001 from "../../../../packages/schema/sql/0001_zelko.sql?raw";
import schema0002 from "../../../../packages/schema/sql/0002_owner_ids.sql?raw";
import {
  ensureOidcProvider,
  getPublishableKey,
  listManagedProjects,
  runQuery,
  type ManagedProject,
} from "./management.server";
import { portalEnv } from "./runtime.server";
import { requireSession } from "./session.server";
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
    });
  }

  for (const record of records) {
    if (byRef.has(record.ref)) continue;
    if (record.ownerId && record.ownerId !== session.user.id) continue;
    result.push(toSummary(record, undefined, session.user));
  }

  return result.sort((a, b) => {
    if (a.registered !== b.registered) return a.registered ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export async function onboardProjectImpl(ref: string): Promise<{
  ref: string;
  issuer: string;
  publishableKey: string;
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

  await runQuery(session.accessToken, ref, `${schema0001}\n\n${schema0002}`);
  const oidc = await ensureOidcProvider(session.accessToken, ref, issuer);
  const publishableKey = await getPublishableKey(session.accessToken, ref);
  if (!publishableKey) {
    throw new Error(
      "Schema and OIDC are installed, but Patiom could not read a publishable key. Check the app's Secrets read permission.",
    );
  }

  const existing = await readProject(ref);
  await putProject({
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
  });

  return { ref, issuer, publishableKey, oidc };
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
  const managed = await listManagedProjects(session.accessToken).catch(() => []);
  const project = await requireOwnedProject(
    ref,
    session.user,
    new Set(managed.map((row) => row.ref)),
  );
  const managedProject = managed.find((row) => row.ref === ref);

  const { adoptLegacyClients, listClientsForProject } = await import("./clients.server");
  await adoptLegacyClients(session, project).catch(() => undefined);
  const clients = await listClientsForProject(session, project);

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
  };
}
