import { describe, expect, it } from "vitest";
import { D1Store, type D1PreparedStatementLike } from "../src/d1-store";
import type { KvNamespaceLike } from "../src/kv-store";
import type { ProjectRecord } from "../src/types";

interface Row {
  ref: string;
  owner_id: string | null;
  supabase_url: string;
  publishable_key: string;
  issuer_base: string;
  status: string;
  created_at: string;
  owner_email: string | null;
  oidc_issuer: string | null;
  onboarded_at: string | null;
  legacy_owner_id: string | null;
  access_token_ttl_seconds: number | null;
}

class FakeD1 {
  readonly rows = new Map<string, Row>();
  reads = 0;

  constructor(rows: Row[] = []) {
    for (const row of rows) this.rows.set(row.ref, row);
  }

  prepare(query: string): D1PreparedStatementLike {
    let values: unknown[] = [];
    const fake = this;
    const statement: D1PreparedStatementLike = {
      bind(...next) {
        values = next;
        return statement;
      },
      async first<T>() {
        fake.reads += 1;
        if (query.includes("from projects where ref")) {
          return (fake.rows.get(String(values[0])) ?? null) as T | null;
        }
        return null;
      },
      async all<T>() {
        fake.reads += 1;
        return { results: [...fake.rows.values()] as T[] };
      },
      async run() {
        if (query.includes("insert into projects")) {
          const [
            ref,
            ownerId,
            supabaseUrl,
            publishableKey,
            issuerBase,
            status,
            createdAt,
            ownerEmail,
            oidcIssuer,
            onboardedAt,
            legacyOwnerId,
            ttl,
          ] = values;
          fake.rows.set(String(ref), {
            ref: String(ref),
            owner_id: ownerId ? String(ownerId) : null,
            supabase_url: String(supabaseUrl),
            publishable_key: String(publishableKey),
            issuer_base: String(issuerBase),
            status: String(status),
            created_at: String(createdAt),
            owner_email: ownerEmail ? String(ownerEmail) : null,
            oidc_issuer: oidcIssuer ? String(oidcIssuer) : null,
            onboarded_at: onboardedAt ? String(onboardedAt) : null,
            legacy_owner_id: legacyOwnerId ? String(legacyOwnerId) : null,
            access_token_ttl_seconds: Number(ttl),
          });
        }
        return {};
      },
    };
    return statement;
  }
}

class FakeCache implements KvNamespaceLike {
  readonly values = new Map<string, string>();
  puts: Array<{ key: string; ttl?: number }> = [];

  async get(key: string) {
    return this.values.get(key) ?? null;
  }

  async put(key: string, value: string, options?: { expirationTtl?: number }) {
    this.values.set(key, value);
    this.puts.push({ key, ttl: options?.expirationTtl });
  }

  async list() {
    return { keys: [...this.values.keys()].map((name) => ({ name })) };
  }
}

const ROW: Row = {
  ref: "demo",
  owner_id: "11111111-1111-4111-8111-111111111111",
  supabase_url: "https://demo.supabase.co",
  publishable_key: "pk_test",
  issuer_base: "patiom.run",
  status: "ready",
  created_at: "2026-01-01T00:00:00.000Z",
  owner_email: null,
  oidc_issuer: "https://demo.patiom.run",
  onboarded_at: "2026-01-01T00:00:00.000Z",
  legacy_owner_id: null,
  access_token_ttl_seconds: 1800,
};

describe("D1Store", () => {
  it("reads from D1 on a cache miss and caches with a short TTL", async () => {
    const d1 = new FakeD1([ROW]);
    const cache = new FakeCache();
    const store = new D1Store(d1, cache);

    const project = await store.getProject("demo");
    expect(project?.accessTokenTtlSeconds).toBe(1800);
    expect(cache.puts).toEqual([{ key: "project:demo", ttl: 60 }]);
  });

  it("uses the cache on subsequent reads", async () => {
    const d1 = new FakeD1([ROW]);
    const cache = new FakeCache();
    const store = new D1Store(d1, cache);

    await store.getProject("demo");
    const reads = d1.reads;
    await store.getProject("demo");
    expect(d1.reads).toBe(reads);
  });

  it("round-trips the TTL through putProject", async () => {
    const d1 = new FakeD1([ROW]);
    const cache = new FakeCache();
    const store = new D1Store(d1, cache);
    const project = (await store.getProject("demo")) as ProjectRecord;

    await store.putProject({ ...project, accessTokenTtlSeconds: 300 });
    expect(d1.rows.get("demo")?.access_token_ttl_seconds).toBe(300);
    expect(JSON.parse(cache.values.get("project:demo") ?? "{}").accessTokenTtlSeconds).toBe(300);
  });

  it("normalizes invalid TTLs to the default", async () => {
    const d1 = new FakeD1([{ ...ROW, access_token_ttl_seconds: 59 }]);
    const store = new D1Store(d1, new FakeCache());
    expect((await store.getProject("demo"))?.accessTokenTtlSeconds).toBe(900);
  });
});
