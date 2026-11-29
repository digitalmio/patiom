import "@tanstack/react-start/server-only";
import { deleteCookie, getCookie, getRequestUrl } from "@tanstack/react-start/server";
import { portalEnv } from "./runtime.server";
import type { SessionData, SessionUser } from "./types";

export const SESSION_COOKIE = "patiom_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

const OAUTH_TOKEN_URL = "https://api.supabase.com/v1/oauth/token";
const PROFILE_URL = "https://api.supabase.com/v1/profile";

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlDecode(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(
    value.length + ((4 - (value.length % 4)) % 4),
    "=",
  );
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export function randomToken(bytes = 32): string {
  const value = new Uint8Array(bytes);
  crypto.getRandomValues(value);
  return base64UrlEncode(value);
}

export function randomState(): string {
  return randomToken(24);
}

export function pkceChallenge(verifier: string): Promise<string> {
  return crypto.subtle
    .digest("SHA-256", new TextEncoder().encode(verifier))
    .then((digest) => base64UrlEncode(new Uint8Array(digest)));
}

function secureSuffix(url: string): string {
  try {
    return new URL(url).protocol === "https:" ? "; Secure" : "";
  } catch {
    return "; Secure";
  }
}

export function sessionCookieHeader(id: string, requestUrl: string, maxAge: number): string {
  return `${SESSION_COOKIE}=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureSuffix(requestUrl)}`;
}

export function clearSessionCookieHeader(requestUrl: string): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureSuffix(requestUrl)}`;
}

export async function putSession(id: string, data: SessionData): Promise<void> {
  await portalEnv().SESSIONS.put(`session:${id}`, JSON.stringify(data), {
    expirationTtl: SESSION_TTL_SECONDS,
  });
}

export async function createSession(data: SessionData): Promise<string> {
  const id = randomToken(32);
  await putSession(id, data);
  return id;
}

export async function deleteSession(id: string): Promise<void> {
  await portalEnv().SESSIONS.delete(`session:${id}`);
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
}

function basicAuth(): string {
  const env = portalEnv();
  return btoa(`${env.SUPABASE_OAUTH_CLIENT_ID}:${env.SUPABASE_OAUTH_CLIENT_SECRET}`);
}

export async function exchangeCode(
  code: string,
  redirectUri: string,
  codeVerifier: string,
): Promise<TokenResponse | null> {
  const response = await fetch(OAUTH_TOKEN_URL, {
    method: "POST",
    headers: {
      authorization: `Basic ${basicAuth()}`,
      "content-type": "application/x-www-form-urlencoded",
      accept: "application/json",
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
    }),
  });
  if (!response.ok) return null;
  return (await response.json()) as TokenResponse;
}

async function refreshTokens(refreshToken: string): Promise<TokenResponse | null> {
  const response = await fetch(OAUTH_TOKEN_URL, {
    method: "POST",
    headers: {
      authorization: `Basic ${basicAuth()}`,
      "content-type": "application/x-www-form-urlencoded",
      accept: "application/json",
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  });
  if (!response.ok) return null;
  return (await response.json()) as TokenResponse;
}

interface ProfileResponse {
  gotrue_id?: string;
  primary_email?: string;
  username?: string;
}

export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = parts[1] ?? "";
    const padded = payload.replace(/-/g, "+").replace(/_/g, "/").padEnd(
      payload.length + ((4 - (payload.length % 4)) % 4),
      "=",
    );
    return JSON.parse(atob(padded)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Supabase's /v1/profile endpoint rejects OAuth access tokens (it only accepts
 * personal access tokens). Every Management API response includes an
 * `X-Gotrue-Id` header, so use that as the stable platform account id.
 */
export async function fetchProfile(accessToken: string): Promise<SessionUser | null> {
  const claims = decodeJwtPayload(accessToken);
  let id: string | null = null;

  for (const path of ["/v1/projects", "/v1/organizations"]) {
    try {
      const response = await fetch(`https://api.supabase.com${path}`, {
        headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
      });
      const headerId = response.headers.get("x-gotrue-id");
      console.log(
        JSON.stringify({
          event: "oauth_identity_probe",
          path,
          status: response.status,
          gotrueId: Boolean(headerId),
        }),
      );
      if (headerId) {
        id = headerId;
        break;
      }
    } catch {
      // Try the next endpoint.
    }
  }

  if (!id && typeof claims?.sub === "string") id = claims.sub;
  if (!id) {
    // Last resort for personal access tokens (and if Supabase opens /profile
    // to OAuth tokens later).
    try {
      const response = await fetch(PROFILE_URL, {
        headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
      });
      if (response.ok) {
        const profile = (await response.json()) as ProfileResponse;
        if (profile.gotrue_id) {
          return {
            id: profile.gotrue_id,
            email: profile.primary_email ?? null,
            username: profile.username ?? null,
          };
        }
      }
    } catch {
      // Fall through to null.
    }
    return null;
  }

  return {
    id,
    email: typeof claims?.email === "string" ? claims.email : null,
    username: typeof claims?.username === "string" ? claims.username : null,
  };
}

/**
 * Reads the session cookie, refreshes expired access tokens, and returns the
 * current owner. Returns null for missing/expired/revoked sessions.
 */
export async function getSessionData(): Promise<SessionData | null> {
  const id = getCookie(SESSION_COOKIE);
  if (!id) return null;

  const env = portalEnv();
  const data = await env.SESSIONS.get<SessionData>(`session:${id}`, "json");
  if (!data?.user?.id || !data.accessToken) {
    await env.SESSIONS.delete(`session:${id}`);
    return null;
  }

  if (data.accessExpiresAt > Date.now() + 60_000) return data;

  const refreshed = await refreshTokens(data.refreshToken);
  if (!refreshed?.access_token) {
    // Concurrent requests can race on refresh-token rotation. If another
    // request already wrote a fresh token, use that instead of signing out.
    const latest = await env.SESSIONS.get<SessionData>(`session:${id}`, "json");
    if (
      latest?.accessToken &&
      latest.accessToken !== data.accessToken &&
      latest.accessExpiresAt > Date.now()
    ) {
      return latest;
    }
    await env.SESSIONS.delete(`session:${id}`);
    deleteCookie(SESSION_COOKIE, { path: "/" });
    return null;
  }

  const next: SessionData = {
    user: data.user,
    accessToken: refreshed.access_token,
    refreshToken: refreshed.refresh_token ?? data.refreshToken,
    accessExpiresAt: Date.now() + (refreshed.expires_in ?? 3600) * 1000,
  };
  await putSession(id, next);
  return next;
}

export async function requireSession(): Promise<SessionData> {
  const session = await getSessionData();
  if (!session) throw new Error("Unauthorized");
  return session;
}

export async function currentRequestUrl(): Promise<string> {
  try {
    return getRequestUrl().toString();
  } catch {
    return portalEnv().DASHBOARD_URL;
  }
}
