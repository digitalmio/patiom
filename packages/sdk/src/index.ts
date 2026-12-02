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

export interface ProjectInfo {
  project: {
    ref: string;
    supabaseUrl: string;
    status: "ready" | "pending";
    accessTokenTtlSeconds: number;
  };
  issuer: string;
  user: { sub: string; email: string | null };
}

export interface PatiomOptions {
  /** Defaults to https://api.patiom.run */
  baseUrl?: string;
  /**
   * The signed-in Supabase user's access token. Call this from your backend
   * or your own control panel; do not use a service-role key.
   */
  getAccessToken: () => string | Promise<string>;
  fetch?: typeof fetch;
}

export class PatiomError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "PatiomError";
  }
}

export interface PatiomClient {
  createClient(input: { name: string; scopes?: string[] }): Promise<CreatedClient>;
  listClients(): Promise<ClientSummary[]>;
  revokeClient(id: string): Promise<boolean>;
  rotateClient(id: string): Promise<CreatedClient>;
  getProject(): Promise<ProjectInfo>;
}

export function createPatiomClient(options: PatiomOptions): PatiomClient {
  const baseUrl = (options.baseUrl ?? "https://api.patiom.run").replace(/\/$/, "");
  const fetcher = options.fetch ?? fetch;

  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await options.getAccessToken();
    const headers = new Headers(init.headers);
    headers.set("authorization", `Bearer ${token}`);
    if (init.body) headers.set("content-type", "application/json");

    const response = await fetcher(`${baseUrl}${path}`, { ...init, headers });
    const text = await response.text();
    const body = text ? (JSON.parse(text) as unknown) : null;
    if (!response.ok) {
      const record = body as { error?: string; message?: string } | null;
      throw new PatiomError(
        response.status,
        record?.error ?? "request_failed",
        record?.message ?? `Patiom request failed with ${response.status}`,
      );
    }
    return body as T;
  }

  return {
    createClient(input) {
      return request<CreatedClient>("/v1/clients", {
        method: "POST",
        body: JSON.stringify({ name: input.name, scopes: input.scopes ?? [] }),
      });
    },
    async listClients() {
      const result = await request<{ clients: ClientSummary[] }>("/v1/clients");
      return result.clients;
    },
    async revokeClient(id) {
      const result = await request<{ revoked: boolean }>(
        `/v1/clients/${encodeURIComponent(id)}`,
        { method: "DELETE" },
      );
      return result.revoked;
    },
    rotateClient(id) {
      return request<CreatedClient>(
        `/v1/clients/${encodeURIComponent(id)}/rotate`,
        { method: "POST" },
      );
    },
    getProject() {
      return request<ProjectInfo>("/v1/project");
    },
  };
}
