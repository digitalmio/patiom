import { createFileRoute } from "@tanstack/react-router";
import { handleConnectCallback } from "../../../server/oauth.server";

export const Route = createFileRoute("/auth/connect/callback")({
  server: {
    handlers: {
      GET: ({ request }) => handleConnectCallback(request),
    },
  },
});
