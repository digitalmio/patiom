import { createFileRoute } from "@tanstack/react-router";
import { handleOAuthCallback } from "../../server/oauth.server";

export const Route = createFileRoute("/auth/callback")({
  server: {
    handlers: {
      GET: ({ request }) => handleOAuthCallback(request),
    },
  },
});
