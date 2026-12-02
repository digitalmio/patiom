import { describe, expect, it } from "vitest";
import {
  generateSigningKeys,
  intersectScopes,
  issueSupabaseToken,
  loadSigningKeys,
  normalizeAccessTokenTtl,
  parseScope,
  parseRetiringJwks,
  publicJwks,
  verifyJwtWithKeySet,
} from "../src";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const NOW = 1_800_000_000;

describe("ES256 signing", () => {
  it("generates, loads and publishes a key", async () => {
    const keys = await generateSigningKeys();
    const loaded = await loadSigningKeys(JSON.stringify({ ...keys.privateJwk, kid: keys.kid }));
    expect(loaded.kid).toBe(keys.kid);
    const jwks = publicJwks([loaded]);
    expect(jwks).toHaveLength(1);
    expect(jwks[0]).toMatchObject({ kty: "EC", crv: "P-256", alg: "ES256", use: "sig" });
    expect(jwks[0]?.d).toBeUndefined();
  });

  it("issues and verifies a Supabase-shaped token", async () => {
    const keys = await generateSigningKeys();
    const issued = await issueSupabaseToken({
      keys,
      issuer: "https://demo.patiom.dev",
      tenantId: "demo",
      userId: USER_ID,
      clientId: "cli_test",
      scopes: ["read:items", "read:orders"],
      email: "dev@example.com",
      jti: "tok_test",
      ttlSeconds: 900,
      now: NOW,
    });

    const claims = await verifyJwtWithKeySet({
      token: issued.token,
      publicJwks: publicJwks([keys]),
      issuer: "https://demo.patiom.dev",
      audience: "authenticated",
      now: NOW + 10,
    });

    expect(claims).toMatchObject({
      iss: "https://demo.patiom.dev",
      aud: "authenticated",
      sub: USER_ID,
      role: "authenticated",
      tenant_id: "demo",
      client_id: "cli_test",
      credential_type: "client_credentials",
      scopes: ["read:items", "read:orders"],
      jti: "tok_test",
    });
    expect(claims.exp).toBe(NOW + 900);
    expect(issued.scope).toBe("read:items read:orders");
  });

  it("accepts retiring keys during rotation", async () => {
    const oldKeys = await generateSigningKeys();
    const newKeys = await generateSigningKeys();
    const issued = await issueSupabaseToken({
      keys: oldKeys,
      issuer: "https://demo.patiom.dev",
      tenantId: "demo",
      userId: USER_ID,
      clientId: "cli_test",
      scopes: [],
      jti: "tok_old",
      now: NOW,
    });
    const retiring = parseRetiringJwks(
      JSON.stringify([{ ...oldKeys.publicJwk, kid: oldKeys.kid }]),
    );
    const claims = await verifyJwtWithKeySet({
      token: issued.token,
      publicJwks: publicJwks([newKeys], retiring),
      issuer: "https://demo.patiom.dev",
      audience: "authenticated",
      now: NOW + 1,
    });
    expect(claims.sub).toBe(USER_ID);
  });
});

describe("access token ttl", () => {
  it("accepts boundaries and normalizes invalid values", () => {
    expect(normalizeAccessTokenTtl(60)).toBe(60);
    expect(normalizeAccessTokenTtl(3600)).toBe(3600);
    expect(normalizeAccessTokenTtl(59)).toBe(900);
    expect(normalizeAccessTokenTtl(3601)).toBe(900);
    expect(normalizeAccessTokenTtl(60.5)).toBe(900);
    expect(normalizeAccessTokenTtl(undefined)).toBe(900);
    expect(normalizeAccessTokenTtl("nope")).toBe(900);
  });
});

describe("scopes", () => {
  it("parses and intersects", () => {
    expect(parseScope(" read:items  read:orders read:items ")).toEqual([
      "read:items",
      "read:orders",
    ]);
    expect(intersectScopes([], ["read:items"])).toEqual(["read:items"]);
    expect(intersectScopes(["read:items"], ["read:items", "read:orders"])).toEqual([
      "read:items",
    ]);
  });
});
