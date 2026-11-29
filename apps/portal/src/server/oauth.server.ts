import "@tanstack/react-start/server-only";
import { portalEnv } from "./runtime.server";
import {
  base64UrlDecode,
  base64UrlEncode,
  clearSessionCookieHeader,
  createSession,
  deleteSession,
  exchangeCode,
  fetchProfile,
  pkceChallenge,
  randomState,
  randomToken,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  sessionCookieHeader,
} from "./session.server";

const AUTHORIZE_URL = "https://api.supabase.com/v1/oauth/authorize";
const OAUTH_COOKIE = "patiom_oauth";
const OAUTH_STATE_TTL_SECONDS = 600;

interface OAuthState {
  state: string;
  verifier: string;
  redirectUri: string;
  issuedAt: number;
}

function cookieValue(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

function secureSuffix(request: Request): string {
  return new URL(request.url).protocol === "https:" ? "; Secure" : "";
}

function stateCookie(request: Request, value: string, maxAge: number): string {
  return `${OAUTH_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureSuffix(request)}`;
}

function clearStateCookie(request: Request): string {
  return stateCookie(request, "", 0);
}

async function sign(value: string): Promise<string> {
  const env = portalEnv();
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(env.SUPABASE_OAUTH_CLIENT_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return base64UrlEncode(new Uint8Array(signature));
}

function redirect(location: string, headers: Headers = new Headers()): Response {
  headers.set("location", location);
  return new Response(null, { status: 302, headers });
}

function isDocsHost(request: Request): boolean {
  const host = new URL(request.url).host;
  return host === "patiom.dev" || host === "www.patiom.dev";
}

function loginError(request: Request, message: string): Response {
  const headers = new Headers();
  headers.append(
    "set-cookie",
    clearStateCookie(request),
  );
  return redirect(`/login?error=${encodeURIComponent(message)}`, headers);
}

export async function startOAuth(request: Request): Promise<Response> {
  if (isDocsHost(request)) {
    const search = new URL(request.url).search;
    return redirect(`https://app.patiom.dev/api/auth/start${search}`);
  }

  const env = portalEnv();
  if (!env.SUPABASE_OAUTH_CLIENT_ID || !env.SUPABASE_OAUTH_CLIENT_SECRET) {
    return loginError(request, "Supabase OAuth is not configured.");
  }

  const origin = new URL(request.url).origin;
  const redirectUri = `${origin}/auth/callback`;
  const verifier = randomToken(32);
  const challenge = await pkceChallenge(verifier);
  const payload: OAuthState = {
    state: randomState(),
    verifier,
    redirectUri,
    issuedAt: Date.now(),
  };
  const encoded = base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const cookie = `${encoded}.${await sign(encoded)}`;

  const url = new URL(AUTHORIZE_URL);
  url.searchParams.set("client_id", env.SUPABASE_OAUTH_CLIENT_ID);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", payload.state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");

  const headers = new Headers();
  headers.append("set-cookie", stateCookie(request, cookie, OAUTH_STATE_TTL_SECONDS));
  return redirect(url.toString(), headers);
}

export async function handleOAuthCallback(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (isDocsHost(request)) {
    return redirect(`https://app.patiom.dev/auth/callback${url.search}`);
  }
  const error = url.searchParams.get("error");
  if (error) {
    const description = url.searchParams.get("error_description") ?? error;
    return loginError(request, description);
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) return loginError(request, "The Supabase callback was incomplete.");

  const raw = cookieValue(request, OAUTH_COOKIE);
  if (!raw) return loginError(request, "The sign-in attempt expired. Try again.");

  const [encoded, signature] = raw.split(".");
  if (!encoded || !signature) {
    return loginError(request, "The sign-in attempt expired. Try again.");
  }
  if ((await sign(encoded)) !== signature) {
    return loginError(request, "The sign-in attempt could not be verified. Try again.");
  }

  let stored: OAuthState;
  try {
    stored = JSON.parse(new TextDecoder().decode(base64UrlDecode(encoded))) as OAuthState;
  } catch {
    return loginError(request, "The sign-in attempt expired. Try again.");
  }

  if (stored.state !== state) {
    return loginError(request, "The sign-in attempt did not match. Try again.");
  }
  if (Date.now() - stored.issuedAt > OAUTH_STATE_TTL_SECONDS * 1000) {
    return loginError(request, "The sign-in attempt expired. Try again.");
  }

  const tokens = await exchangeCode(code, stored.redirectUri, stored.verifier);
  if (!tokens?.access_token || !tokens.refresh_token) {
    return loginError(request, "Supabase did not return usable tokens. Try again.");
  }

  const user = await fetchProfile(tokens.access_token);
  if (!user) {
    return loginError(
      request,
      "Could not identify your Supabase organization. Make sure the selected organization has at least one project, then try again.",
    );
  }

  const id = await createSession({
    user,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    accessExpiresAt: Date.now() + (tokens.expires_in ?? 3600) * 1000,
  });

  const headers = new Headers();
  headers.append("set-cookie", sessionCookieHeader(id, request.url, SESSION_TTL_SECONDS));
  headers.append("set-cookie", clearStateCookie(request));
  return redirect("/", headers);
}

export async function handleSignOut(request: Request): Promise<Response> {
  if (isDocsHost(request)) {
    return redirect("https://app.patiom.dev/login");
  }

  const id = cookieValue(request, SESSION_COOKIE);
  if (id) await deleteSession(id);
  const headers = new Headers();
  headers.append("set-cookie", clearSessionCookieHeader(request.url));
  return redirect("/login", headers);
}
