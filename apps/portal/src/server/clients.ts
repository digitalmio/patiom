import { createServerFn } from "@tanstack/react-start";
import { normalizeEmail, normalizeName, normalizeScopes } from "../lib/clients";
import type { ClientSummary } from "./types";

export const listClients = createServerFn({ method: "GET" })
  .validator((data: { ref?: string }) => ({ ref: String(data?.ref ?? "") }))
  .handler(async ({ data }): Promise<ClientSummary[]> => {
    const { listClientsImpl } = await import("./clients.server");
    return listClientsImpl(data.ref);
  });

export const createClient = createServerFn({ method: "POST" })
  .validator((data: { ref?: string; name?: string; scopes?: unknown; email?: unknown }) => ({
    ref: String(data?.ref ?? ""),
    name: normalizeName(data?.name),
    scopes: normalizeScopes(data?.scopes),
    email: normalizeEmail(data?.email),
  }))
  .handler(async ({ data }) => {
    const { createClientImpl } = await import("./clients.server");
    return createClientImpl(data);
  });

export const rotateClient = createServerFn({ method: "POST" })
  .validator((data: { ref?: string; id?: string }) => ({
    ref: String(data?.ref ?? ""),
    id: String(data?.id ?? ""),
  }))
  .handler(async ({ data }) => {
    const { rotateClientImpl } = await import("./clients.server");
    return rotateClientImpl(data);
  });

export const revokeClient = createServerFn({ method: "POST" })
  .validator((data: { ref?: string; id?: string }) => ({
    ref: String(data?.ref ?? ""),
    id: String(data?.id ?? ""),
  }))
  .handler(async ({ data }) => {
    const { revokeClientImpl } = await import("./clients.server");
    return revokeClientImpl(data);
  });
