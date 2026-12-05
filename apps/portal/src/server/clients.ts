import { createServerFn } from "@tanstack/react-start";
import { normalizeName, normalizeScopes } from "../lib/clients";
import type { ClientSummary, SupabaseAuthUser } from "./types";

export const listClients = createServerFn({ method: "GET" })
  .validator((data: { ref?: string }) => ({ ref: String(data?.ref ?? "") }))
  .handler(async ({ data }): Promise<ClientSummary[]> => {
    const { listClientsImpl } = await import("./clients.server");
    return listClientsImpl(data.ref);
  });

export const searchProjectUsers = createServerFn({ method: "GET" })
  .validator((data: { ref?: string; query?: string }) => ({
    ref: String(data?.ref ?? ""),
    query: String(data?.query ?? ""),
  }))
  .handler(async ({ data }): Promise<SupabaseAuthUser[]> => {
    const { searchAuthUsersImpl } = await import("./clients.server");
    return searchAuthUsersImpl(data.ref, data.query);
  });

export const createClient = createServerFn({ method: "POST" })
  .validator((data: { ref?: string; name?: string; scopes?: unknown; subjectUserId?: unknown }) => ({
    ref: String(data?.ref ?? ""),
    name: normalizeName(data?.name),
    scopes: normalizeScopes(data?.scopes),
    subjectUserId: String(data?.subjectUserId ?? ""),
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
