import "@tanstack/react-start/server-only";
import { validateAccessTokenTtl } from "../lib/settings";
import { putProject, recordControlEvent } from "./control.server";
import { requireProjectAccess } from "./projects.server";

export async function updateProjectTtlImpl(data: {
  ref: string;
  accessTokenTtlSeconds: unknown;
}): Promise<{ accessTokenTtlSeconds: number }> {
  const { user, project } = await requireProjectAccess(data.ref);
  const ttl = validateAccessTokenTtl(data.accessTokenTtlSeconds);
  const previous = project.accessTokenTtlSeconds;

  if (previous !== ttl) {
    project.accessTokenTtlSeconds = ttl;
    await putProject(project);
    await recordControlEvent({
      ownerId: user.id,
      projectRef: project.ref,
      event: "access_token_ttl_changed",
      actor: user.username ?? user.email ?? user.id,
      detail: { from: previous, to: ttl },
    });
  }

  return { accessTokenTtlSeconds: ttl };
}
