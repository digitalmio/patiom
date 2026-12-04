import { issueSupabaseToken, publicJwks, verifyJwtWithKeySet, generateSigningKeys } from "@patiom/core";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { MemoryStore } from "../src/store";
import type { AppDeps, AuthUser, ProjectRecord } from "../src/types";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const REF = "demo";
const PROJECT: ProjectRecord = {
  ref: REF,
  supabaseUrl: "https://demo.supabase.co",
  publishableKey: "pk_test",
  issuerBase: "patiom.run",
  status: "ready",
  createdAt: new Date(0).toISOString(),
};

interface Captured {
  url: string;
  body: unknown;
  headers: Headers;
}

describe("api", () => {
  let app: ReturnType<typeof createApp>;
  let deps: AppDeps;
  let captured: Captured[] = [];
  let keys: Awaited<ReturnType<typeof generateSigningKeys>>;
  let userToken: string;

  beforeAll(async () => {
    keys = await generateSigningKeys();
    userToken = (
      await issueSupabaseToken({
        keys,
        issuer: "https://demo.supabase.co/auth/v1",
        tenantId: REF,
        userId: USER_ID,
        clientId: "cli_user",
        scopes: [],
        jti: "tok_user",
      })
    ).token;
    const store = new MemoryStore([PROJECT]);
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      captured.push({ url, body, headers: new Headers(init?.headers) });

      if (url.endsWith("/rest/v1/rpc/patiom_verify_client")) {
        if (body?.p_client_id === "cli_test" && body?.p_client_secret === "secret") {
          return Response.json({
            user_id: USER_ID,
            email: "dev@example.com",
            scopes: ["read:items", "read:orders"],
          });
        }
        return Response.json(null);
      }
      if (url.endsWith("/rest/v1/rpc/patiom_create_client")) {
        return Response.json([{ client_id: "cli_new", client_secret: "zcs_new" }]);
      }
      if (url.endsWith("/rest/v1/rpc/patiom_list_clients")) {
        return Response.json([
          {
            id: "cli_new",
            name: "Production",
            scopes: ["read:items"],
            created_at: new Date(0).toISOString(),
            last_used_at: null,
            revoked_at: null,
          },
        ]);
      }
      if (url.endsWith("/rest/v1/rpc/patiom_revoke_client")) return Response.json(true);
      if (url.endsWith("/rest/v1/rpc/patiom_rotate_client")) {
        return Response.json([{ client_id: "cli_new", client_secret: "zcs_rotated" }]);
      }
      return new Response("not found", { status: 404 });
    };

    deps = {
      store,
      keys,
      publicJwks: publicJwks([keys]),
      baseDomains: ["localhost"],
      fetcher,
      now: () => Date.now(),
      log: () => undefined,
      verifySupabaseUser: async (): Promise<AuthUser> => {
        return { sub: USER_ID, email: "dev@example.com" };
      },
    };
    app = createApp(deps);
  });

  it("serves a root index on tenant and admin hosts", async () => {
    const tenant = await app.request("http://demo.localhost/");
    expect(tenant.status).toBe(200);
    const tenantBody = (await tenant.json()) as Record<string, unknown>;
    expect(tenantBody.issuer).toBe("http://demo.localhost");
    expect(tenantBody.token_endpoint).toBe("http://demo.localhost/oauth/token");

    const admin = await app.request("http://api.localhost/");
    expect(admin.status).toBe(200);
    const adminBody = (await admin.json()) as Record<string, unknown>;
    expect(adminBody.name).toBe("Patiom API");
  });

  it("serves discovery and JWKS on a tenant host", async () => {
    const discovery = await app.request("http://demo.localhost/.well-known/openid-configuration");
    expect(discovery.status).toBe(200);
    const body = (await discovery.json()) as Record<string, unknown>;
    expect(body.issuer).toBe("http://demo.localhost");
    expect(body.token_endpoint).toBe("http://demo.localhost/oauth/token");
    expect(body.grant_types_supported).toEqual(["client_credentials"]);

    const jwks = await app.request("http://demo.localhost/.well-known/jwks.json");
    expect(jwks.status).toBe(200);
    const jwksBody = (await jwks.json()) as { keys: Array<Record<string, unknown>> };
    expect(jwksBody.keys[0]?.alg).toBe("ES256");
  });

  it("issues a Supabase-shaped JWT for client credentials", async () => {
    captured = [];
    const response = await app.request("http://demo.localhost/oauth/token", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        authorization: `Basic ${btoa("cli_test:secret")}`,
      },
      body: "grant_type=client_credentials&scope=read%3Aitems",
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      access_token: string;
      token_type: string;
      expires_in: number;
      scope: string;
    };
    expect(body.token_type).toBe("Bearer");
    expect(body.expires_in).toBe(900);
    expect(body.scope).toBe("read:items");

    const claims = await verifyJwtWithKeySet({
      token: body.access_token,
      publicJwks: deps.publicJwks,
      issuer: "http://demo.localhost",
      audience: "authenticated",
    });
    expect(claims).toMatchObject({
      sub: USER_ID,
      role: "authenticated",
      tenant_id: REF,
      client_id: "cli_test",
      scopes: ["read:items"],
    });
    expect(captured[0]?.url).toBe("https://demo.supabase.co/rest/v1/rpc/patiom_verify_client");
    expect(captured[0]?.headers.get("apikey")).toBe("pk_test");
  });

  it("uses the project access token lifetime", async () => {
    for (const ttl of [60, 1800, 3600]) {
      const ttlApp = createApp({
        ...deps,
        store: new MemoryStore([{ ...PROJECT, accessTokenTtlSeconds: ttl }]),
      });
      const response = await ttlApp.request("http://demo.localhost/oauth/token", {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          authorization: `Basic ${btoa("cli_test:secret")}`,
        },
        body: "grant_type=client_credentials&scope=read%3Aitems",
      });
      expect(response.status).toBe(200);
      const body = (await response.json()) as {
        access_token: string;
        expires_in: number;
      };
      expect(body.expires_in).toBe(ttl);
      const claims = await verifyJwtWithKeySet({
        token: body.access_token,
        publicJwks: deps.publicJwks,
        issuer: "http://demo.localhost",
        audience: "authenticated",
      });
      expect((claims.exp ?? 0) - (claims.iat ?? 0)).toBe(ttl);
    }
  });

  it("falls back to 900 for an invalid project TTL", async () => {
    for (const ttl of [59, 3601]) {
      const ttlApp = createApp({
        ...deps,
        store: new MemoryStore([{ ...PROJECT, accessTokenTtlSeconds: ttl }]),
      });
      const response = await ttlApp.request("http://demo.localhost/oauth/token", {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          authorization: `Basic ${btoa("cli_test:secret")}`,
        },
        body: "grant_type=client_credentials&scope=read%3Aitems",
      });
      const body = (await response.json()) as { expires_in: number };
      expect(body.expires_in).toBe(900);
    }
  });

  it("rejects a bad client secret", async () => {
    const response = await app.request("http://demo.localhost/oauth/token", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        authorization: `Basic ${btoa("cli_test:wrong")}`,
      },
      body: "grant_type=client_credentials",
    });
    expect(response.status).toBe(401);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe("invalid_client");
  });

  it("rejects an unknown scope", async () => {
    const response = await app.request("http://demo.localhost/oauth/token", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        authorization: `Basic ${btoa("cli_test:secret")}`,
      },
      body: "grant_type=client_credentials&scope=admin",
    });
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe("invalid_scope");
  });

  it("creates a client through the admin API with a Supabase user token", async () => {
    captured = [];
    const response = await app.request("http://api.localhost/v1/clients", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ name: "Production", scopes: ["read:items"] }),
    });
    expect(response.status).toBe(201);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.client_id).toBe("cli_new");
    expect(body.client_secret).toBe("zcs_new");
    expect(captured[0]?.url).toBe("https://demo.supabase.co/rest/v1/rpc/patiom_create_client");
    expect(captured[0]?.headers.get("authorization")).toBe(`Bearer ${userToken}`);
    expect(captured[0]?.headers.get("apikey")).toBe("pk_test");
  });

  it("returns the project and issuer for the owner", async () => {
    const response = await app.request("http://api.localhost/v1/project", {
      headers: { authorization: `Bearer ${userToken}` },
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      project: { ref: string };
      issuer: string;
      user: { sub: string };
    };
    expect(body.project.ref).toBe(REF);
    expect(body.issuer).toBe("http://demo.localhost");
    expect(body.user.sub).toBe(USER_ID);
  });

  it("lists, revokes and rotates clients", async () => {
    const list = await app.request("http://api.localhost/v1/clients", {
      headers: { authorization: `Bearer ${userToken}` },
    });
    expect(list.status).toBe(200);
    const listBody = (await list.json()) as { clients: unknown[] };
    expect(listBody.clients).toHaveLength(1);

    const rotate = await app.request("http://api.localhost/v1/clients/cli_new/rotate", {
      method: "POST",
      headers: { authorization: `Bearer ${userToken}` },
    });
    expect(rotate.status).toBe(200);
    expect(((await rotate.json()) as Record<string, unknown>).client_secret).toBe(
      "zcs_rotated",
    );

    const revoke = await app.request("http://api.localhost/v1/clients/cli_new", {
      method: "DELETE",
      headers: { authorization: `Bearer ${userToken}` },
    });
    expect(revoke.status).toBe(200);
    expect(((await revoke.json()) as Record<string, unknown>).revoked).toBe(true);
  });

  it("requires a bearer token for the admin API", async () => {
    const response = await app.request("http://api.localhost/v1/clients");
    expect(response.status).toBe(401);
  });

  it("does not serve the admin API on a tenant host", async () => {
    const response = await app.request("http://demo.localhost/v1/clients");
    expect(response.status).toBe(404);
  });
});
