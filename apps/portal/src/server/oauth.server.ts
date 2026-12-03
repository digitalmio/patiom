import "@tanstack/react-start/server-only";
import {
  base64UrlDecode,
  base64UrlEncode,
  pkceChallenge,
  randomState,
  randomToken,
  requireSession,
} from "./session.server";
import {
  claimProjectsForConnection,
  exchangeManagementCode,
  organizationForToken,
  upsertConnection,
} from "./connections.server";
import { portalEnv } from "./runtime.server";

const AUTHORIZE_URL = "https://api.supabase.com/v1/oauth/authorize";
const OAUTH_COOKIE = "patiom_connect";
const OAUTH_STATE_TTL_SECONDS = 600;

interface ConnectState {
  state: string;
  verifier: string;
  redirectUri: string;
  userId: string;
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
    new TextEncoder().encode(env.BETTER_AUTH_SECRET),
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

function connectError(request: Request, message: string): Response {
  const headers = new Headers();
  headers.append("set-cookie", clearStateCookie(request));
  return redirect(`/?connect_error=${encodeURIComponent(message)}`, headers);
}

export async function startConnect(request: Request): Promise<Response> {
  if (isDocsHost(request)) {
    return redirect("https://app.patiom.dev/api/connect/start");
  }

  const session = await requireSession().catch(() => null);
  if (!session) return redirect("/login");

  const env = portalEnv();
  if (!env.SUPABASE_OAUTH_CLIENT_ID || !env.SUPABASE_OAUTH_CLIENT_SECRET) {
    return connectError(request, "Supabase OAuth is not configured.");
  }

  const origin = new URL(request.url).origin;
  const redirectUri = `${origin}/auth/connect/callback`;
  const verifier = randomToken(32);
  const challenge = await pkceChallenge(verifier);
  const payload: ConnectState = {
    state: randomState(),
    verifier,
    redirectUri,
    userId: session.user.id,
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

export async function handleConnectCallback(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (isDocsHost(request)) {
    return redirect(`https://app.patiom.dev/auth/connect/callback${url.search}`);
  }

  const error = url.searchParams.get("error");
  if (error) {
    const description = url.searchParams.get("error_description") ?? error;
    return connectError(request, description);
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) return connectError(request, "The Supabase callback was incomplete.");

  const raw = cookieValue(request, OAUTH_COOKIE);
  if (!raw) return connectError(request, "The connection attempt expired. Try again.");

  const [encoded, signature] = raw.split(".");
  if (!encoded || !signature) {
    return connectError(request, "The connection attempt expired. Try again.");
  }
  if ((await sign(encoded)) !== signature) {
    return connectError(request, "The connection attempt could not be verified.");
  }

  let stored: ConnectState;
  try {
    stored = JSON.parse(new TextDecoder().decode(base64UrlDecode(encoded))) as ConnectState;
  } catch {
    return connectError(request, "The connection attempt expired. Try again.");
  }

  if (stored.state !== state) {
    return connectError(request, "The connection attempt did not match. Try again.");
  }
  if (Date.now() - stored.issuedAt > OAUTH_STATE_TTL_SECONDS * 1000) {
    return connectError(request, "The connection attempt expired. Try again.");
  }

  const session = await requireSession().catch(() => null);
  if (!session) return redirect("/login");
  if (stored.userId !== session.user.id) {
    return connectError(request, "Sign in again before connecting Supabase.");
  }

  const tokens = await exchangeManagementCode(code, stored.redirectUri, stored.verifier);
  if (!tokens?.access_token || !tokens.refresh_token) {
    return connectError(request, "Supabase did not return usable tokens. Try again.");
  }

  let orgSlug: string;
  try {
    const organization = await organizationForToken(tokens.access_token);
    orgSlug = organization.slug;
  } catch (cause) {
    return connectError(
      request,
      cause instanceof Error ? cause.message : "Could not read the Supabase organization.",
    );
  }

  const connection = await upsertConnection({
    ownerId: session.user.id,
    orgSlug,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresIn: tokens.expires_in ?? 3600,
    scopes: null,
  });

  await claimProjectsForConnection(session.user, connection).catch((error) => {
    console.error(
      JSON.stringify({
        event: "connect_claim_failed",
        message: error instanceof Error ? error.message : String(error),
      }),
    );
  });

  const headers = new Headers();
  headers.append("set-cookie", clearStateCookie(request));
  return redirect(`/?connected=${encodeURIComponent(orgSlug)}`, headers);
}
