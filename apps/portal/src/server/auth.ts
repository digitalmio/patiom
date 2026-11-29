import { createServerFn } from "@tanstack/react-start";

export type { SessionUser } from "./types";

export const getSession = createServerFn({ method: "GET" }).handler(async () => {
  const { getSessionData } = await import("./session.server");
  const session = await getSessionData();
  return session?.user ?? null;
});

export const getRequestHostname = createServerFn({ method: "GET" }).handler(async () => {
  const { getRequestHost } = await import("@tanstack/react-start/server");
  return getRequestHost();
});
