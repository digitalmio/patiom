import { describe, expect, it } from "vitest";
import { validateAccessTokenTtl } from "../src/lib/settings";

describe("validateAccessTokenTtl", () => {
  it("accepts the boundaries", () => {
    expect(validateAccessTokenTtl(60)).toBe(60);
    expect(validateAccessTokenTtl(900)).toBe(900);
    expect(validateAccessTokenTtl(3600)).toBe(3600);
  });

  it("rejects values outside the range", () => {
    expect(() => validateAccessTokenTtl(59)).toThrow("between 60 and 3600");
    expect(() => validateAccessTokenTtl(3601)).toThrow("between 60 and 3600");
  });

  it("rejects non-integers and strings", () => {
    expect(() => validateAccessTokenTtl(60.5)).toThrow("whole number");
    expect(() => validateAccessTokenTtl("900")).toThrow("whole number");
    expect(() => validateAccessTokenTtl(null)).toThrow("whole number");
  });
});
