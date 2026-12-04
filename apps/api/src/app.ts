import {
  OauthError,
  issueSupabaseToken,
  newTokenId,
  normalizeAccessTokenTtl,
  parseScope,
} from "@patiom/core";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { cors } from "hono/cors";
import { decodeJwt } from "jose";
import {
  SupabaseUserVerifier,
  isAdminHost,
  issuerFromUrl,
  refFromIssuer,
  tenantRefFromHost,
} from "./auth";
import {
  SupabaseConfigError,
  SupabaseRpcError,
  createClient,
  listClients,
  revokeClient,
  rotateClient,
  verifyClient,
} from "./supabase";
import { oauthFailure, parseTokenRequest } from "./token-request";
import type { AppDeps, ProjectRecord } from "./types";

type Variables = {
  project: ProjectRecord;
};

type AppContext = Context<{ Variables: Variables }>;

const TOKEN_RATE_LIMIT = 120;
const ADMIN_RATE_LIMIT = 120;

export function createApp(deps: AppDeps) {
  const app = new Hono<{ Variables: Variables }>();
  const buckets = new Map<string, { count: number; resetAt: number }>();
  const userVerifier = new SupabaseUserVerifier(deps);

  app.use(
    "*",
    cors({
      origin: "*",
      allowHeaders: ["authorization", "content-type", "apikey"],
      allowMethods: ["GET", "POST", "DELETE", "OPTIONS"],
      maxAge: 86400,
    }),
  );

  app.get("/healthz", (c) => c.json({ ok: true }));

  // A root index makes the service discoverable instead of returning a bare
  // 404 when someone opens the API or issuer host in a browser.
  app.get("/", (c) => {
    const host = new URL(c.req.url).host;
    const issuer = issuerFromUrl(c.req.url);
    const ref = tenantRefFromHost(host, deps.baseDomains);

    if (ref) {
      return c.json(
        {
          name: "Patiom issuer",
          project: ref,
          issuer,
          token_endpoint: `${issuer}/oauth/token`,
          discovery: `${issuer}/.well-known/openid-configuration`,
          jwks: `${issuer}/.well-known/jwks.json`,
          docs: "https://patiom.dev/docs/api",
        },
        200,
        { "cache-control": "public, max-age=300" },
      );
    }

    if (isAdminHost(host, deps.baseDomains)) {
      return c.json(
        {
          name: "Patiom API",
          docs: "https://patiom.dev/docs/api",
          health: `${issuer}/healthz`,
          issuer: "https://<project-ref>.patiom.run",
        },
        200,
        { "cache-control": "public, max-age=300" },
      );
    }

    return c.json({ error: "not_found" }, 404);
  });

  const tenantMiddleware: MiddlewareHandler<{ Variables: Variables }> = async (c, next) => {
    const ref = tenantRefFromHost(new URL(c.req.url).host, deps.baseDomains);
    if (!ref) return c.json({ error: "unknown_issuer" }, 404);
    const project = await deps.store.getProject(ref);
    if (!project) return c.json({ error: "project_not_onboarded" }, 404);
    c.set("project", project);
    await next();
  };

  // Issuer endpoints ---------------------------------------------------------

  app.use("/.well-known/*", tenantMiddleware);
  app.use("/oauth/token", tenantMiddleware);
  app.use("/oauth/authorize", tenantMiddleware);
  app.use("/jwks", tenantMiddleware);
  app.use("/jwks.json", tenantMiddleware);

  // OIDC discovery documents conventionally advertise an authorization
  // endpoint. Patiom is a client_credentials issuer, so the endpoint exists
  // only to keep strict OIDC discovery clients happy.
  app.get("/oauth/authorize", (c) =>
    c.json(
      {
        error: "unsupported_response_type",
        error_description: "Patiom only supports the client_credentials grant",
      },
      400,
    ),
  );

  const metadata = (c: AppContext) => {
    const issuer = issuerFromUrl(c.req.url);
    return c.json(
      {
        issuer,
        authorization_endpoint: `${issuer}/oauth/authorize`,
        token_endpoint: `${issuer}/oauth/token`,
        jwks_uri: `${issuer}/.well-known/jwks.json`,
        grant_types_supported: ["client_credentials"],
        token_endpoint_auth_methods_supported: [
          "client_secret_basic",
          "client_secret_post",
        ],
        response_types_supported: ["code"],
        subject_types_supported: ["public"],
        id_token_signing_alg_values_supported: ["ES256"],
        scopes_supported: [],
        claims_supported: [
          "iss",
          "sub",
          "aud",
          "exp",
          "iat",
          "role",
          "tenant_id",
          "client_id",
          "credential_type",
          "scopes",
          "scope",
          "email",
          "plan",
        ],
      },
      200,
      { "cache-control": "public, max-age=300" },
    );
  };

  app.get("/.well-known/openid-configuration", metadata);
  // Some OIDC clients look for the OAuth alias; keep it identical.
  app.get("/.well-known/oauth-authorization-server", metadata);

  const jwks = (c: AppContext) =>
    c.json({ keys: deps.publicJwks }, 200, {
      "cache-control": "public, max-age=300",
    });

  app.get("/.well-known/jwks.json", jwks);
  // Compatibility with clients that ignore jwks_uri and try standard paths.
  app.get("/.well-known/jwks", jwks);
  app.get("/jwks", jwks);
  app.get("/jwks.json", jwks);

  app.post("/oauth/token", async (c) => {
    const project = c.get("project");
    if (project.status !== "ready") {
      return c.json({ error: "project_not_ready" }, 403);
    }

    const ip = c.req.header("cf-connecting-ip") ?? "local";
    if (!take(buckets, `token:${ip}`, TOKEN_RATE_LIMIT, 60_000, deps.now())) {
      return c.json({ error: "rate_limited" }, 429, {
        "retry-after": "60",
      });
    }

    const parsed = await parseTokenRequest(c.req.raw);
    if (!parsed) {
      return oauthFailure(new OauthError("invalid_request", "Malformed token request", 400));
    }
    if (parsed.grantType !== "client_credentials") {
      return oauthFailure(
        new OauthError(
          "unsupported_grant_type",
          "Only client_credentials is supported",
          400,
        ),
      );
    }
    if (!parsed.clientId || !parsed.clientSecret) {
      return oauthFailure(new OauthError("invalid_client", "Client authentication failed", 401));
    }

    let verified;
    try {
      verified = await verifyClient(deps, project, parsed.clientId, parsed.clientSecret);
    } catch (error) {
      if (error instanceof SupabaseRpcError) throw error;
      throw error;
    }
    if (!verified) {
      deps.log({
        event: "token_invalid_client",
        tenant_id: project.ref,
        client_id: parsed.clientId,
      });
      return oauthFailure(new OauthError("invalid_client", "Client authentication failed", 401));
    }

    const requested = parseScope(parsed.scope);
    const unknown = requested.filter((scope) => !verified.scopes.includes(scope));
    if (unknown.length > 0) {
      return oauthFailure(
        new OauthError("invalid_scope", `Unknown scope: ${unknown.join(", ")}`, 400),
      );
    }
    const granted = requested.length > 0 ? requested : [...verified.scopes];

    const issuer = issuerFromUrl(c.req.url);
    const token = await issueSupabaseToken({
      keys: deps.keys,
      issuer,
      tenantId: project.ref,
      userId: verified.user_id,
      clientId: parsed.clientId,
      scopes: granted,
      ...(verified.email ? { email: verified.email } : {}),
      jti: newTokenId(),
      ttlSeconds: normalizeAccessTokenTtl(project.accessTokenTtlSeconds),
    });

    deps.log({
      event: "token_issued",
      tenant_id: project.ref,
      client_id: parsed.clientId,
      user_id: verified.user_id,
      scopes: granted.length,
    });

    return c.json(
      {
        access_token: token.token,
        token_type: "Bearer",
        expires_in: token.expiresIn,
        scope: token.scope,
      },
      200,
      { "cache-control": "no-store", pragma: "no-cache" },
    );
  });

  // Admin API ----------------------------------------------------------------

  app.use("/v1/*", async (c, next) => {
    if (!isAdminHost(new URL(c.req.url).host, deps.baseDomains)) {
      return c.json({ error: "not_found" }, 404);
    }
    await next();
  });

  app.get("/v1/project", async (c) => {
    const auth = await authenticateAdmin(c, deps, userVerifier);
    if (auth instanceof Response) return auth;
    const requestUrl = new URL(c.req.url);
    const issuerHost = requestUrl.host.replace(/^api\./, `${auth.project.ref}.`);
    return c.json({
      project: {
        ref: auth.project.ref,
        supabaseUrl: auth.project.supabaseUrl,
        status: auth.project.status,
        accessTokenTtlSeconds: normalizeAccessTokenTtl(auth.project.accessTokenTtlSeconds),
      },
      issuer: `${requestUrl.protocol}//${issuerHost}`,
      user: { sub: auth.user.sub, email: auth.user.email ?? null },
    });
  });

  app.post("/v1/clients", async (c) => {
    const auth = await authenticateAdmin(c, deps, userVerifier);
    if (auth instanceof Response) return auth;

    if (!take(buckets, `admin:${auth.user.sub}`, ADMIN_RATE_LIMIT, 60_000, deps.now())) {
      return c.json({ error: "rate_limited" }, 429, { "retry-after": "60" });
    }

    const body = (await c.req.json().catch(() => null)) as
      | { name?: unknown; scopes?: unknown }
      | null;
    if (!body || typeof body.name !== "string") {
      return c.json({ error: "invalid_request", message: "name is required" }, 400);
    }
    const name = body.name.trim();
    if (name.length === 0 || name.length > 100) {
      return c.json({ error: "invalid_request", message: "name must be 1-100 chars" }, 400);
    }
    const scopes = Array.isArray(body.scopes)
      ? body.scopes.filter((scope): scope is string => typeof scope === "string")
      : [];
    if (scopes.length > 50 || scopes.some((scope) => scope.length > 100)) {
      return c.json({ error: "invalid_request", message: "invalid scopes" }, 400);
    }

    const created = await createClient(deps, auth.project, auth.token, name, scopes);
    deps.log({
      event: "client_created",
      tenant_id: auth.project.ref,
      user_id: auth.user.sub,
      client_id: created.client_id,
    });
    return c.json(created, 201, { "cache-control": "no-store" });
  });

  app.get("/v1/clients", async (c) => {
    const auth = await authenticateAdmin(c, deps, userVerifier);
    if (auth instanceof Response) return auth;
    const clients = await listClients(deps, auth.project, auth.token);
    return c.json({ clients });
  });

  app.delete("/v1/clients/:id", async (c) => {
    const auth = await authenticateAdmin(c, deps, userVerifier);
    if (auth instanceof Response) return auth;
    const revoked = await revokeClient(deps, auth.project, auth.token, c.req.param("id"));
    if (!revoked) return c.json({ error: "not_found" }, 404);
    deps.log({
      event: "client_revoked",
      tenant_id: auth.project.ref,
      user_id: auth.user.sub,
      client_id: c.req.param("id"),
    });
    return c.json({ revoked: true });
  });

  app.post("/v1/clients/:id/rotate", async (c) => {
    const auth = await authenticateAdmin(c, deps, userVerifier);
    if (auth instanceof Response) return auth;
    const rotated = await rotateClient(deps, auth.project, auth.token, c.req.param("id"));
    if (!rotated) return c.json({ error: "not_found" }, 404);
    deps.log({
      event: "client_rotated",
      tenant_id: auth.project.ref,
      user_id: auth.user.sub,
      client_id: rotated.client_id,
    });
    return c.json(rotated, 200, { "cache-control": "no-store" });
  });

  app.notFound((c) => c.json({ error: "not_found" }, 404));

  app.onError((error, c) => {
    if (error instanceof OauthError) return oauthFailure(error);
    if (error instanceof SupabaseConfigError) {
      deps.log({ event: "project_misconfigured", message: error.message });
      return c.json({ error: "project_misconfigured", message: error.message }, 503);
    }
    if (error instanceof SupabaseRpcError) {
      deps.log({
        event: "supabase_rpc_error",
        fn: error.fn,
        status: error.status,
        body: error.body.slice(0, 500),
      });
      return c.json({ error: "supabase_error" }, 502);
    }
    deps.log({
      event: "error",
      message: error instanceof Error ? error.message : String(error),
      path: new URL(c.req.url).pathname,
    });
    return c.json({ error: "internal_error" }, 500);
  });

  return app;
}

async function authenticateAdmin(
  c: AppContext,
  deps: AppDeps,
  verifier: SupabaseUserVerifier,
): Promise<{ token: string; project: ProjectRecord; user: { sub: string; email?: string } } | Response> {
  const header = c.req.header("authorization");
  if (!header || !/^Bearer\s+/i.test(header)) {
    return c.json({ error: "unauthorized" }, 401, {
      "www-authenticate": 'Bearer realm="patiom"',
    });
  }
  const token = header.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return c.json({ error: "unauthorized" }, 401);
  }

  let issuer: unknown;
  try {
    issuer = decodeJwt(token).iss;
  } catch {
    return c.json({ error: "invalid_token" }, 401);
  }
  const ref = refFromIssuer(issuer);
  if (!ref) return c.json({ error: "invalid_token" }, 401);

  const project = await deps.store.getProject(ref);
  if (!project) {
    return c.json(
      {
        error: "project_not_onboarded",
        message: "This Supabase project is not registered with Patiom",
      },
      404,
    );
  }
  if (project.status !== "ready") {
    return c.json(
      {
        error: "project_not_ready",
        message: "Finish onboarding this project before creating clients",
      },
      409,
    );
  }

  try {
    const user = deps.verifySupabaseUser
      ? await deps.verifySupabaseUser(token, project)
      : await verifier.verify(token, project);
    return { token, project, user };
  } catch (error) {
    deps.log({
      event: "admin_auth_failure",
      tenant_id: ref,
      message: error instanceof Error ? error.message : String(error),
    });
    return c.json({ error: "invalid_token" }, 401);
  }
}

function take(
  buckets: Map<string, { count: number; resetAt: number }>,
  key: string,
  limit: number,
  windowMs: number,
  now: number,
): boolean {
  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (current.count >= limit) return false;
  current.count += 1;
  return true;
}
