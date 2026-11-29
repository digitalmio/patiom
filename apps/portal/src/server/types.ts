export interface SessionUser {
  /** Supabase platform account id (gotrue_id). */
  id: string;
  email: string | null;
  username: string | null;
}

export interface SessionData {
  user: SessionUser;
  accessToken: string;
  refreshToken: string;
  /** Unix milliseconds. */
  accessExpiresAt: number;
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
  /** One-time migration from the pre-dashboard project owner. */
  legacyOwnerId?: string;
}

export interface ClientSummary {
  id: string;
  name: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface ProjectSummary {
  ref: string;
  name: string;
  region: string;
  status: string;
  registered: boolean;
  issuer: string;
  owner: boolean;
}

export interface ProjectDetail extends ProjectSummary {
  supabaseUrl: string;
  publishableKey: string;
  createdAt: string;
  oidcIssuer: string;
  clients: ClientSummary[];
}
