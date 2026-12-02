import { createServerFn } from "@tanstack/react-start";

export const updateProjectTtl = createServerFn({ method: "POST" })
  .validator((data: { ref?: string; accessTokenTtlSeconds?: unknown }) => ({
    ref: String(data?.ref ?? ""),
    accessTokenTtlSeconds: data?.accessTokenTtlSeconds,
  }))
  .handler(async ({ data }) => {
    const { updateProjectTtlImpl } = await import("./settings.server");
    return updateProjectTtlImpl(data);
  });
