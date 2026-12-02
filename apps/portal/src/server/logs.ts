import { createServerFn } from "@tanstack/react-start";

export const getAuditEvents = createServerFn({ method: "GET" })
  .validator(
    (data: { ref?: string; limit?: unknown; before?: unknown; event?: unknown }) => {
      const limit = Number(data?.limit ?? 50);
      return {
        ref: String(data?.ref ?? ""),
        limit: Number.isFinite(limit) ? Math.max(1, Math.min(Math.trunc(limit), 100)) : 50,
        before: typeof data?.before === "string" && data.before ? data.before : null,
        event: typeof data?.event === "string" && data.event ? data.event : null,
      };
    },
  )
  .handler(async ({ data }) => {
    const { getAuditEventsImpl } = await import("./clients.server");
    return getAuditEventsImpl(data.ref, data);
  });
