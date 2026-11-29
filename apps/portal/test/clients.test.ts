import { describe, expect, it } from "vitest";
import { normalizeEmail, normalizeName, normalizeScopes } from "../src/lib/clients";

describe("normalizeName", () => {
  it("trims and collapses whitespace", () => {
    expect(normalizeName("  Acme   production  ")).toBe("Acme production");
  });

  it("rejects empty names", () => {
    expect(() => normalizeName("   ")).toThrow("Enter a client name");
  });

  it("rejects names over 100 characters", () => {
    expect(() => normalizeName("x".repeat(101))).toThrow("limited to 100");
  });
});

describe("normalizeScopes", () => {
  it("splits comma and space separated scopes", () => {
    expect(normalizeScopes("read:items, write:orders  delete:items")).toEqual([
      "read:items",
      "write:orders",
      "delete:items",
    ]);
  });

  it("deduplicates scopes", () => {
    expect(normalizeScopes(["read:items", "read:items", "write:orders"])).toEqual([
      "read:items",
      "write:orders",
    ]);
  });

  it("allows an empty scope list", () => {
    expect(normalizeScopes("")).toEqual([]);
  });

  it("rejects invalid scope characters", () => {
    expect(() => normalizeScopes("read items!")).toThrow("Invalid scope");
  });

  it("rejects more than 50 scopes", () => {
    const scopes = Array.from({ length: 51 }, (_, index) => `scope:${index}`);
    expect(() => normalizeScopes(scopes)).toThrow("at most 50 scopes");
  });
});

describe("normalizeEmail", () => {
  it("returns null for an empty email", () => {
    expect(normalizeEmail("")).toBeNull();
    expect(normalizeEmail("   ")).toBeNull();
  });

  it("trims a valid email", () => {
    expect(normalizeEmail("  ops@acme.com  ")).toBe("ops@acme.com");
  });

  it("rejects an invalid email", () => {
    expect(() => normalizeEmail("not-an-email")).toThrow("valid customer email");
  });
});
