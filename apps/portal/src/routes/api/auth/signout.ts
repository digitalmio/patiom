import { createFileRoute } from "@tanstack/react-router";
import { handleSignOut } from "../../../server/oauth.server";

export const Route = createFileRoute("/api/auth/signout")({
  server: {
    handlers: {
      POST: ({ request }) => handleSignOut(request),
    },
  },
});
