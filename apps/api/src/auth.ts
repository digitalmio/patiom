import { decodeJwt, decodeProtectedHeader, importJWK, jwtVerify, type JWK } from "jose";
import type { AppDeps, AuthUser, ProjectRecord } from "./types";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface JwksCacheEntry {
  keys: JWK[];
  expiresAt: number;
}

/**
 * Verifies a Supabase Auth user JWT against the project's public JWKS.
 * Requires the project to use asymmetric signing keys; legacy HS256 projects
 * cannot be verified safely from outside the project.
 */
export class SupabaseUserVerifier {
  private readonly cache = new Map<string, JwksCacheEntry>();

  constructor(private readonly deps: AppDeps) {}

  private async jwks(project: ProjectRecord): Promise<JWK[]> {
    const cached = this.cache.get(project.ref);
    const now = this.deps.now();
    if (cached && cached.expiresAt > now) return cached.keys;

    const base = project.supabaseUrl.replace(/\/$/, "");
    const response = await this.deps.fetcher(`${base}/auth/v1/.well-known/jwks.json`, {
      headers: { accept: "application/json" },
    });
    if (!response.ok) {
      throw new Error(`Supabase JWKS fetch failed with ${response.status}`);
    }
    const body = (await response.json()) as { keys?: JWK[] };
    const keys = (body.keys ?? []).filter((key) => key.kty !== "oct");
    if (keys.length === 0) {
      throw new Error(
        "Supabase project has no asymmetric signing keys; migrate to ES256/RS256 first",
      );
    }
    this.cache.set(project.ref, { keys, expiresAt: now + 5 * 60_000 });
    return keys;
  }

  async verify(token: string, project: ProjectRecord): Promise<AuthUser> {
    const payload = decodeJwt(token);
    const expectedIssuer = `${project.supabaseUrl.replace(/\/$/, "")}/auth/v1`;
    if (payload.iss !== expectedIssuer) {
      throw new Error("Supabase JWT issuer does not match the project");
    }

    const header = decodeProtectedHeader(token);
    const keys = await this.jwks(project);
    const candidates = header.kid
      ? keys.filter((key) => key.kid === header.kid)
      : keys;
    if (candidates.length === 0) throw new Error("No matching Supabase JWKS key");

    let verified = false;
    let lastError: unknown;
    for (const key of candidates) {
      try {
        const alg = key.alg ?? "ES256";
        const publicKey = await importJWK(key, alg);
        await jwtVerify(token, publicKey, {
          issuer: expectedIssuer,
          audience: "authenticated",
          algorithms: [alg],
        });
        verified = true;
        break;
      } catch (error) {
        lastError = error;
      }
    }
    if (!verified) {
      throw lastError instanceof Error ? lastError : new Error("Invalid Supabase JWT");
    }

    const sub = payload.sub;
    if (typeof sub !== "string" || !UUID_RE.test(sub)) {
      throw new Error("Supabase JWT subject must be a UUID");
    }
    if (payload.role !== "authenticated") {
      throw new Error("Supabase JWT role must be authenticated");
    }

    return {
      sub,
      ...(typeof payload.email === "string" ? { email: payload.email } : {}),
    };
  }
}

export function refFromIssuer(issuer: unknown): string | null {
  if (typeof issuer !== "string") return null;
  const match = /^https:\/\/([a-z0-9]+)\.supabase\.co\/auth\/v1\/?$/i.exec(issuer);
  return match?.[1] ?? null;
}

const RESERVED_LABELS = new Set(["api", "app", "www", "auth", "admin", "status", "docs"]);

export function tenantRefFromHost(
  host: string,
  baseDomains: string | string[],
): string | null {
  const clean = host.toLowerCase().replace(/:\d+$/, "");
  const domains = Array.isArray(baseDomains) ? baseDomains : [baseDomains];
  for (const baseDomain of domains) {
    if (clean === baseDomain) continue;
    const suffix = `.${baseDomain}`;
    if (!clean.endsWith(suffix)) continue;
    const label = clean.slice(0, -suffix.length);
    if (!label || label.includes(".") || RESERVED_LABELS.has(label)) continue;
    return label;
  }
  return null;
}

export function isAdminHost(host: string, baseDomains: string | string[]): boolean {
  const clean = host.toLowerCase().replace(/:\d+$/, "");
  const domains = Array.isArray(baseDomains) ? baseDomains : [baseDomains];
  return domains.some((baseDomain) => clean === `api.${baseDomain}`);
}

export function issuerFromUrl(url: string): string {
  return new URL(url).origin;
}
