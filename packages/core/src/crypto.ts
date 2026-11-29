import { base64UrlEncode, toHex, utf8 } from "./encoding";

/** Cryptographically random, URL-safe secret. 32 bytes = 256 bits by default. */
export function randomSecret(bytes = 32): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return base64UrlEncode(buf);
}

/**
 * HMAC-SHA256 with a server-side pepper. High-entropy secrets make a plain
 * SHA-256 acceptable, but the pepper means a database dump alone is not
 * enough to verify guesses offline.
 */
export async function hashSecret(value: string, pepper: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    utf8(pepper) as BufferSource,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, utf8(value) as BufferSource);
  return toHex(new Uint8Array(signature));
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", utf8(value) as BufferSource);
  return toHex(new Uint8Array(digest));
}

/** Length-independent of the inputs; both operands are fixed-size hex hashes. */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Visible, non-secret identifier for a stored credential. */
export function secretPrefix(secret: string, length = 12): string {
  return secret.slice(0, length);
}

export function inviteToken(): string {
  return randomSecret(24);
}
