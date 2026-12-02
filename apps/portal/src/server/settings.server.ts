import "@tanstack/react-start/server-only";
import { validateAccessTokenTtl } from "../lib/settings";
import { putProject, recordControlEvent } from "./control.server";
import { requireOwnedProject } from "./projects.server";
import { requireSession } from "./session.server";

export async function updateProjectTtlImpl(data: {
  ref: string;
  accessTokenTtlSeconds: unknown;
}): Promise<{ accessTokenTtlSeconds: number }> {
  const session = await requireSession();
  const project = await requireOwnedProject(data.ref, session.user);
  const ttl = validateAccessTokenTtl(data.accessTokenTtlSeconds);
  const previous = project.accessTokenTtlSeconds;

  if (previous !== ttl) {
    project.accessTokenTtlSeconds = ttl;
    await putProject(project);
    await recordControlEvent({
      ownerId: session.user.id,
      projectRef: project.ref,
      event: "access_token_ttl_changed",
      actor: session.user.username ?? session.user.email ?? session.user.id,
      detail: { from: previous, to: ttl },
    });
  }

  return { accessTokenTtlSeconds: ttl };
}
