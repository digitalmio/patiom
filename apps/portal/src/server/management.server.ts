import "@tanstack/react-start/server-only";

const MANAGEMENT_API = "https://api.supabase.com/v1";

export class ManagementError extends Error {
  constructor(
    readonly status: number,
    readonly path: string,
    readonly body: string,
  ) {
    super(
      status === 401
        ? "Your Supabase session expired. Sign in again."
        : status === 403
          ? "Supabase denied that action. Sign out, re-authorize Patiom, and confirm the OAuth app has projects:read, database:write, and auth:write."
          : `Supabase Management API ${path} failed with ${status}`,
    );
    this.name = "ManagementError";
  }
}

async function managementFetch(
  accessToken: string,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("authorization", `Bearer ${accessToken}`);
  headers.set("accept", "application/json");
  if (init.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  return fetch(`${MANAGEMENT_API}${path}`, { ...init, headers });
}

export async function managementJson<T>(
  accessToken: string,
  path: string,
  init: RequestInit = {},
  allowed: number[] = [200, 201],
): Promise<T> {
  const response = await managementFetch(accessToken, path, init);
  const text = await response.text();
  if (!allowed.includes(response.status)) {
    throw new ManagementError(response.status, path, text.slice(0, 500));
  }
  return (text ? JSON.parse(text) : null) as T;
}

export interface ManagedProject {
  ref: string;
  name: string;
  region: string;
  status: string;
  organization_slug?: string;
  organization_id?: string;
}

export async function listManagedProjects(accessToken: string): Promise<ManagedProject[]> {
  const projects = await managementJson<ManagedProject[]>(accessToken, "/projects");
  return (projects ?? []).map((project) => ({
    ref: project.ref,
    name: project.name,
    region: project.region,
    status: project.status,
    organization_slug: project.organization_slug,
    organization_id: project.organization_id,
  }));
}

export interface ManagedOrganization {
  id: string;
  slug: string;
  name: string;
}

export async function listManagedOrganizations(
  accessToken: string,
): Promise<ManagedOrganization[]> {
  const organizations = await managementJson<ManagedOrganization[]>(
    accessToken,
    "/organizations",
  );
  return (organizations ?? []).map((organization) => ({
    id: organization.id,
    slug: organization.slug,
    name: organization.name,
  }));
}

export async function runQuery<T = unknown>(
  accessToken: string,
  ref: string,
  query: string,
): Promise<T> {
  return managementJson<T>(
    accessToken,
    `/projects/${encodeURIComponent(ref)}/database/query`,
    { method: "POST", body: JSON.stringify({ query }) },
    [200, 201],
  );
}

interface ApiKey {
  api_key?: string | null;
  type?: string | null;
  name?: string | null;
}

export async function getPublishableKey(accessToken: string, ref: string): Promise<string> {
  // Deliberately do not use ?reveal=true. The publishable key is safe to read;
  // secret keys stay masked. If this response is masked, onboarding falls back
  // to asking the owner to paste the publishable key.
  const keys = await managementJson<ApiKey[]>(
    accessToken,
    `/projects/${encodeURIComponent(ref)}/api-keys`,
  ).catch(() => []);
  const list = Array.isArray(keys) ? keys : [];
  const publishable =
    list.find((key) => key.type === "publishable") ??
    list.find((key) => /publishable/i.test(key.name ?? "")) ??
    list.find((key) => /anon/i.test(key.name ?? ""));
  const value = publishable?.api_key ?? null;
  return value && !value.includes("*") ? value : "";
}

interface ThirdPartyAuth {
  oidc_issuer_url?: string | null;
}

export type OidcResult = "present" | "created";

export async function ensureOidcProvider(
  accessToken: string,
  ref: string,
  issuer: string,
): Promise<OidcResult> {
  const path = `/projects/${encodeURIComponent(ref)}/config/auth/third-party-auth`;

  const existing = await managementJson<ThirdPartyAuth[]>(accessToken, path).catch(() => null);
  if (Array.isArray(existing) && existing.some((row) => row.oidc_issuer_url === issuer)) {
    return "present";
  }

  const response = await managementFetch(accessToken, path, {
    method: "POST",
    body: JSON.stringify({ oidc_issuer_url: issuer }),
  });
  if (response.ok) return "created";

  const text = await response.text();
  if (response.status === 409 || /already exists|duplicate/i.test(text)) return "present";
  if (response.status === 401) throw new ManagementError(401, path, text.slice(0, 500));
  throw new ManagementError(response.status, path, text.slice(0, 500));
}
