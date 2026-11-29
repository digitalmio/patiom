import type { AppDeps, AuthUser, ProjectRecord } from "./types";

export interface VerifiedClient {
  user_id: string;
  email: string | null;
  scopes: string[];
}

export interface CreatedClient {
  client_id: string;
  client_secret: string;
}

export interface ClientSummary {
  id: string;
  name: string;
  scopes: string[];
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
  use_count: number;
}

export class SupabaseRpcError extends Error {
  constructor(
    readonly status: number,
    readonly fn: string,
    readonly body: string,
  ) {
    super(`Supabase RPC ${fn} failed with ${status}`);
    this.name = "SupabaseRpcError";
  }
}

export class SupabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SupabaseConfigError";
  }
}

async function rpc<T>(
  deps: AppDeps,
  project: ProjectRecord,
  fn: string,
  args: Record<string, unknown>,
  jwt?: string,
): Promise<T> {
  if (!project.publishableKey) {
    throw new SupabaseConfigError(
      `Project ${project.ref} has no publishable key configured`,
    );
  }
  const base = project.supabaseUrl.replace(/\/$/, "");
  const headers = new Headers({
    apikey: project.publishableKey,
    "content-type": "application/json",
    accept: "application/json",
    "cache-control": "no-store",
  });
  if (jwt) headers.set("authorization", `Bearer ${jwt}`);

  const response = await deps.fetcher(`${base}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers,
    body: JSON.stringify(args),
  });

  const text = await response.text();
  if (!response.ok) throw new SupabaseRpcError(response.status, fn, text);
  return (text ? JSON.parse(text) : null) as T;
}

export async function verifyClient(
  deps: AppDeps,
  project: ProjectRecord,
  clientId: string,
  clientSecret: string,
): Promise<VerifiedClient | null> {
  const result = await rpc<VerifiedClient | null>(deps, project, "patiom_verify_client", {
    p_client_id: clientId,
    p_client_secret: clientSecret,
  });
  return result ?? null;
}

export async function createClient(
  deps: AppDeps,
  project: ProjectRecord,
  jwt: string,
  name: string,
  scopes: string[],
): Promise<CreatedClient> {
  const rows = await rpc<CreatedClient[]>(deps, project, "patiom_create_client", {
    p_name: name,
    p_scopes: scopes,
  }, jwt);
  const row = rows[0];
  if (!row) throw new SupabaseRpcError(500, "patiom_create_client", "empty result");
  return row;
}

export async function listClients(
  deps: AppDeps,
  project: ProjectRecord,
  jwt: string,
): Promise<ClientSummary[]> {
  return rpc<ClientSummary[]>(deps, project, "patiom_list_clients", {}, jwt);
}

export async function revokeClient(
  deps: AppDeps,
  project: ProjectRecord,
  jwt: string,
  clientId: string,
): Promise<boolean> {
  return rpc<boolean>(deps, project, "patiom_revoke_client", { p_id: clientId }, jwt);
}

export async function rotateClient(
  deps: AppDeps,
  project: ProjectRecord,
  jwt: string,
  clientId: string,
): Promise<CreatedClient | null> {
  const rows = await rpc<CreatedClient[]>(deps, project, "patiom_rotate_client", {
    p_id: clientId,
  }, jwt);
  return rows[0] ?? null;
}

export async function verifyAdminUser(
  deps: AppDeps,
  token: string,
  project: ProjectRecord,
): Promise<AuthUser> {
  if (deps.verifySupabaseUser) return deps.verifySupabaseUser(token, project);
  const { SupabaseUserVerifier } = await import("./auth");
  return new SupabaseUserVerifier(deps).verify(token, project);
}
