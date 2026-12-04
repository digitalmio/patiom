import type { PublicJwk, SigningKeys } from "@patiom/core";

export interface ProjectRecord {
  /** Supabase project ref, e.g. rtmsptglfwpozzozqthg. */
  ref: string;
  /** https://<ref>.supabase.co */
  supabaseUrl: string;
  /** sb_publishable_... (safe to expose; required as the apikey header). */
  publishableKey: string;
  /** Base domain used for the issuer, e.g. patiom.run. */
  issuerBase: string;
  status: "ready" | "pending";
  createdAt: string;
  ownerId?: string;
  ownerEmail?: string;
  oidcIssuer?: string;
  onboardedAt?: string;
  legacyOwnerId?: string;
  /** M2M access-token lifetime in seconds. Defaults to 900. */
  accessTokenTtlSeconds?: number;
}

export interface Store {
  getProject(ref: string): Promise<ProjectRecord | null>;
  putProject(project: ProjectRecord): Promise<void>;
  listProjects(): Promise<ProjectRecord[]>;
}

export interface AuthUser {
  sub: string;
  email?: string;
}

export interface AppDeps {
  store: Store;
  keys: SigningKeys;
  publicJwks: PublicJwk[];
  baseDomains: string[];
  fetcher: typeof fetch;
  now: () => number;
  log: (event: Record<string, unknown>) => void;
  /**
   * Injectable for tests. Production uses Supabase JWKS verification.
   */
  verifySupabaseUser?: (token: string, project: ProjectRecord) => Promise<AuthUser>;
}
