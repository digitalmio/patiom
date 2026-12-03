import "@tanstack/react-start/server-only";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { getAuth } from "./better-auth.server";
import type { SessionUser } from "./types";

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlDecode(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(
    value.length + ((4 - (value.length % 4)) % 4),
    "=",
  );
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export function randomToken(bytes = 32): string {
  const value = new Uint8Array(bytes);
  crypto.getRandomValues(value);
  return base64UrlEncode(value);
}

export function randomState(): string {
  return randomToken(24);
}

export function pkceChallenge(verifier: string): Promise<string> {
  return crypto.subtle
    .digest("SHA-256", new TextEncoder().encode(verifier))
    .then((digest) => base64UrlEncode(new Uint8Array(digest)));
}

export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = parts[1] ?? "";
    const padded = payload.replace(/-/g, "+").replace(/_/g, "/").padEnd(
      payload.length + ((4 - (payload.length % 4)) % 4),
      "=",
    );
    return JSON.parse(atob(padded)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Produces a stable UUID for a Better Auth user. Supabase RLS compares
 * `auth.uid()` with the `user_id` stored on clients, so the portal and the
 * token issuer must derive the same UUID from the Patiom user id.
 */
export async function uuidFromString(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  const bytes = new Uint8Array(digest).slice(0, 16);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function portalUserUuid(userId: string): Promise<string> {
  return uuidFromString(`patiom-user:${userId}`);
}

export interface PortalSession {
  user: SessionUser;
}

export async function getSessionData(): Promise<PortalSession | null> {
  const session = await getAuth().api.getSession({
    headers: getRequestHeaders(),
  });
  if (!session?.user) return null;

  const name = session.user.name?.trim() || null;
  return {
    user: {
      id: session.user.id,
      email: session.user.email ?? null,
      username: name,
      name,
      image: session.user.image ?? null,
    },
  };
}

export async function requireSession(): Promise<PortalSession> {
  const session = await getSessionData();
  if (!session) throw new Error("Unauthorized");
  return session;
}
