import type { JWTPayload } from "jose";
import { signJwt, type SigningKeys } from "./keys";

export const ACCESS_TOKEN_TTL_SECONDS = 900;
export const MIN_ACCESS_TOKEN_TTL_SECONDS = 60;
export const MAX_ACCESS_TOKEN_TTL_SECONDS = 3600;

/**
 * Project records may be old or hand-edited. Keep the token endpoint safe:
 * invalid values fall back to the 15-minute default.
 */
export function normalizeAccessTokenTtl(value: unknown): number {
  const ttl = typeof value === "number" ? value : Number(value);
  if (
    !Number.isInteger(ttl) ||
    ttl < MIN_ACCESS_TOKEN_TTL_SECONDS ||
    ttl > MAX_ACCESS_TOKEN_TTL_SECONDS
  ) {
    return ACCESS_TOKEN_TTL_SECONDS;
  }
  return ttl;
}

export interface SupabaseTokenClaims {
  iss: string;
  aud: string;
  sub: string;
  role: "authenticated";
  tenant_id: string;
  client_id: string;
  credential_type: "client_credentials";
  scopes: string[];
  scope: string;
  plan?: string;
  email?: string;
  jti: string;
  iat: number;
  exp: number;
}

export interface IssuedSupabaseToken {
  token: string;
  expiresIn: number;
  scope: string;
}

/**
 * Mints the JWT Supabase verifies through Third-Party Auth. Keep this token
 * short-lived: Supabase caches JWKS and has no per-token revocation.
 */
export async function issueSupabaseToken(args: {
  keys: SigningKeys;
  issuer: string;
  tenantId: string;
  userId: string;
  clientId: string;
  scopes: string[];
  audience?: string;
  plan?: string;
  email?: string;
  jti: string;
  ttlSeconds?: number;
  now?: number;
}): Promise<IssuedSupabaseToken> {
  const ttl = args.ttlSeconds ?? ACCESS_TOKEN_TTL_SECONDS;
  const scope = args.scopes.join(" ");
  const claims: JWTPayload = {
    role: "authenticated",
    tenant_id: args.tenantId,
    client_id: args.clientId,
    credential_type: "client_credentials",
    scopes: args.scopes,
    scope,
    ...(args.plan ? { plan: args.plan } : {}),
    ...(args.email ? { email: args.email } : {}),
  };

  const token = await signJwt({
    keys: args.keys,
    claims,
    issuer: args.issuer,
    audience: args.audience ?? "authenticated",
    subject: args.userId,
    jti: args.jti,
    ttlSeconds: ttl,
    ...(args.now ? { now: args.now } : {}),
  });

  return { token, expiresIn: ttl, scope };
}

export function parseScope(scope: string | null | undefined): string[] {
  if (!scope) return [];
  return [
    ...new Set(
      scope
        .split(/\s+/)
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
}

/**
 * Requested scopes must be a subset of what the client is allowed. No scope
 * requested means the client's full scope set.
 */
export function intersectScopes(requested: string[], allowed: string[]): string[] {
  if (requested.length === 0) return [...allowed];
  const allowedSet = new Set(allowed);
  return requested.filter((scope) => allowedSet.has(scope));
}

export function newTokenId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return `tok_${[...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}
