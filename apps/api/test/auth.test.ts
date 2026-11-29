import {
  generateSigningKeys,
  issueSupabaseToken,
  publicJwks,
  type SigningKeys,
} from "@patiom/core";
import { beforeAll, describe, expect, it } from "vitest";
import { SupabaseUserVerifier, refFromIssuer, tenantRefFromHost, isAdminHost } from "../src/auth";
import { MemoryStore } from "../src/store";
import type { AppDeps, ProjectRecord } from "../src/types";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const ISSUER = "https://demo.supabase.co/auth/v1";

describe("host routing", () => {
  it("resolves tenant hosts and rejects reserved labels", () => {
    expect(tenantRefFromHost("abc.patiom.dev", "patiom.dev")).toBe("abc");
    expect(tenantRefFromHost("abc.patiom.dev:443", "patiom.dev")).toBe("abc");
    expect(tenantRefFromHost("api.patiom.dev", "patiom.dev")).toBeNull();
    expect(tenantRefFromHost("a.b.patiom.dev", "patiom.dev")).toBeNull();
    expect(tenantRefFromHost("patiom.dev", "patiom.dev")).toBeNull();
    expect(isAdminHost("api.patiom.dev", "patiom.dev")).toBe(true);
    expect(
      tenantRefFromHost("abc.patiom.run", ["patiom.dev", "patiom.run"]),
    ).toBe("abc");
    expect(isAdminHost("api.patiom.run", ["patiom.dev", "patiom.run"])).toBe(true);
  });

  it("derives refs from Supabase issuers", () => {
    expect(refFromIssuer(ISSUER)).toBe("demo");
    expect(refFromIssuer("https://demo.supabase.co/auth/v1/")).toBe("demo");
    expect(refFromIssuer("https://evil.example/auth/v1")).toBeNull();
  });
});

describe("Supabase user verifier", () => {
  let supabaseKeys: SigningKeys;
  let patiomKeys: SigningKeys;
  let deps: AppDeps;
  let project: ProjectRecord;

  beforeAll(async () => {
    supabaseKeys = await generateSigningKeys();
    patiomKeys = await generateSigningKeys();
    project = {
      ref: "demo",
      supabaseUrl: "https://demo.supabase.co",
      publishableKey: "pk_test",
      issuerBase: "patiom.dev",
      status: "ready",
      createdAt: new Date(0).toISOString(),
    };
    deps = {
      store: new MemoryStore([project]),
      keys: patiomKeys,
      publicJwks: publicJwks([patiomKeys]),
      baseDomains: ["patiom.dev"],
      now: () => Date.now(),
      log: () => undefined,
      fetcher: async (input) => {
        if (String(input).endsWith("/auth/v1/.well-known/jwks.json")) {
          return Response.json({ keys: publicJwks([supabaseKeys]) });
        }
        return new Response("not found", { status: 404 });
      },
    };
  });

  it("verifies a Supabase-shaped user JWT", async () => {
    const token = (
      await issueSupabaseToken({
        keys: supabaseKeys,
        issuer: ISSUER,
        tenantId: "demo",
        userId: USER_ID,
        clientId: "cli_user",
        scopes: [],
        jti: "tok_user",
      })
    ).token;

    const verifier = new SupabaseUserVerifier(deps);
    const user = await verifier.verify(token, project);
    expect(user.sub).toBe(USER_ID);
  });

  it("rejects a token signed by a different key", async () => {
    const token = (
      await issueSupabaseToken({
        keys: patiomKeys,
        issuer: ISSUER,
        tenantId: "demo",
        userId: USER_ID,
        clientId: "cli_user",
        scopes: [],
        jti: "tok_user",
      })
    ).token;

    const verifier = new SupabaseUserVerifier(deps);
    await expect(verifier.verify(token, project)).rejects.toThrow();
  });
});
