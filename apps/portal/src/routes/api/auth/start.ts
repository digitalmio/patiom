import { createFileRoute } from "@tanstack/react-router";
import { startOAuth } from "../../../server/oauth.server";

export const Route = createFileRoute("/api/auth/start")({
  server: {
    handlers: {
      GET: ({ request }) => startOAuth(request),
    },
  },
});
