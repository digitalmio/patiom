interface PortalKv {
  get(key: string): Promise<string | null>;
  get<T>(key: string, type: "json"): Promise<T | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
  list(options?: { prefix?: string }): Promise<{ keys: Array<{ name: string }> }>;
}

declare module "cloudflare:workers" {
  export const env: {
    PROJECTS: PortalKv;
    SESSIONS: PortalKv;
    CONTROL_DB: unknown;
    SUPABASE_OAUTH_CLIENT_ID: string;
    SUPABASE_OAUTH_CLIENT_SECRET: string;
    DASHBOARD_URL: string;
    ISSUER_BASE: string;
    API_BASE: string;
  };
}

declare module "*.sql?raw" {
  const content: string;
  export default content;
}
