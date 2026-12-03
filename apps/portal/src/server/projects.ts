import { createServerFn } from "@tanstack/react-start";
import type { ConnectionSummary, ProjectDetail, ProjectSummary } from "./types";

export const getProjects = createServerFn({ method: "GET" }).handler(
  async (): Promise<ProjectSummary[]> => {
    const { getProjectsImpl } = await import("./projects.server");
    return getProjectsImpl();
  },
);

export const getConnections = createServerFn({ method: "GET" }).handler(
  async (): Promise<ConnectionSummary[]> => {
    const { getConnectionsImpl } = await import("./projects.server");
    return getConnectionsImpl();
  },
);

export const onboardProject = createServerFn({ method: "POST" })
  .validator((data: { ref?: string }) => ({ ref: String(data?.ref ?? "") }))
  .handler(async ({ data }) => {
    const { onboardProjectImpl } = await import("./projects.server");
    return onboardProjectImpl(data.ref);
  });

export const completeOnboarding = createServerFn({ method: "POST" })
  .validator((data: { ref?: string; publishableKey?: string }) => ({
    ref: String(data?.ref ?? ""),
    publishableKey: String(data?.publishableKey ?? ""),
  }))
  .handler(async ({ data }) => {
    const { completeOnboardingImpl } = await import("./projects.server");
    return completeOnboardingImpl(data);
  });

export const checkIssuer = createServerFn({ method: "GET" })
  .validator((data: { ref?: string }) => ({ ref: String(data?.ref ?? "") }))
  .handler(async ({ data }) => {
    const { checkIssuerImpl } = await import("./projects.server");
    return checkIssuerImpl(data.ref);
  });

export const getProject = createServerFn({ method: "GET" })
  .validator((data: { ref?: string }) => ({ ref: String(data?.ref ?? "") }))
  .handler(async ({ data }): Promise<ProjectDetail> => {
    const { getProjectImpl } = await import("./projects.server");
    return getProjectImpl(data.ref);
  });
