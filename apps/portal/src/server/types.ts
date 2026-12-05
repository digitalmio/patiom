export interface SessionUser {
  /** Better Auth user id. */
  id: string;
  email: string | null;
  username: string | null;
  name?: string | null;
  image?: string | null;
}

export interface ConnectionRecord {
  id: string;
  ownerId: string;
  orgSlug: string;
  accessToken: string;
  refreshToken: string;
  /** Unix milliseconds. */
  accessExpiresAt: number;
  scopes: string | null;
  status: "active" | "reauth_required";
  lastError: string | null;
  lastRefreshedAt: string | null;
  /** Unix milliseconds. Internal refresh lease. */
  refreshLockUntil: number | null;
  refreshLockId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConnectionSummary {
  id: string;
  orgSlug: string;
  status: "active" | "reauth_required";
  lastError: string | null;
  createdAt: string;
}

export interface SupabaseProject {
  ref: string;
  name: string;
  region: string;
  status: string;
  organizationSlug: string;
}

export interface ProjectRecord {
  ref: string;
  supabaseUrl: string;
  publishableKey: string;
  issuerBase: string;
  status: "ready" | "pending";
  createdAt: string;
  /** Supabase platform account that owns this Patiom project. */
  ownerId?: string;
  ownerEmail?: string;
  oidcIssuer?: string;
  onboardedAt?: string;
  /** Supabase Management OAuth connection that can reach this project. */
  connectionId?: string;
  /** One-time migration from the pre-dashboard project owner. */
  legacyOwnerId?: string;
  /** M2M access-token lifetime in seconds. Default 900. */
  accessTokenTtlSeconds: number;
}

export interface SupabaseAuthUser {
  id: string;
  email: string;
  name: string | null;
  providers: string[];
  emailConfirmedAt: string | null;
  createdAt: string;
  lastSignInAt: string | null;
}

export interface ClientSummary {
  id: string;
  name: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  useCount: number;
}

export interface AuditEventDetail {
  name?: string;
  scopes?: string[];
}

export interface AuditEvent {
  id: string;
  event: string;
  clientId: string | null;
  clientName: string | null;
  detail: AuditEventDetail | null;
  createdAt: string;
}

export interface TokenStats {
  total: number;
  activeClients: number;
  lastIssuedAt: string | null;
  daily: Array<{ date: string; count: number }>;
  topClients: Array<{ clientId: string; name: string | null; count: number }>;
}

export interface ProjectSummary {
  ref: string;
  name: string;
  region: string;
  status: string;
  registered: boolean;
  issuer: string;
  owner: boolean;
  clientCount: number;
  revokedCount: number;
  tokens7d: number;
  activeClients7d: number;
}

export interface ProjectDetail extends ProjectSummary {
  supabaseUrl: string;
  publishableKey: string;
  createdAt: string;
  oidcIssuer: string;
  accessTokenTtlSeconds: number;
  clients: ClientSummary[];
  stats: TokenStats;
}
