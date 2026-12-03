interface PortalKv {
  get(key: string): Promise<string | null>;
  get<T>(key: string, type: "json"): Promise<T | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
  list(options?: { prefix?: string }): Promise<{ keys: Array<{ name: string }> }>;
}

interface PortalD1Result<T> {
  results: T[];
  meta: { changes: number; last_row_id: number };
}

interface PortalD1Statement {
  bind(...values: unknown[]): PortalD1Statement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<PortalD1Result<T>>;
  run(): Promise<unknown>;
}

interface PortalD1 {
  prepare(query: string): PortalD1Statement;
  batch<T = unknown>(statements: PortalD1Statement[]): Promise<PortalD1Result<T>[]>;
  exec(query: string): Promise<unknown>;
}

interface PortalEmailAddress {
  email: string;
  name: string;
}

interface PortalEmail {
  send(message: {
    to: string | PortalEmailAddress | Array<string | PortalEmailAddress>;
    from: string | PortalEmailAddress;
    subject: string;
    html?: string;
    text?: string;
  }): Promise<{ messageId: string }>;
}

declare module "cloudflare:workers" {
  export const env: {
    PROJECTS: PortalKv;
    EMAIL?: PortalEmail;
    BETTER_AUTH_SECRET: string;
    BETTER_AUTH_URL: string;
    GITHUB_CLIENT_ID: string;
    GITHUB_CLIENT_SECRET: string;
    AUTH_EMAIL_FROM: string;
    AUTH_EMAIL_NAME?: string;
    AUTH_DEV_OTP?: string;
    OTP_HOURLY_LIMIT?: string;
    OTP_DAILY_LIMIT?: string;
    CONTROL_DB: PortalD1;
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
