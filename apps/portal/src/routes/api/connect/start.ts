import { createFileRoute } from "@tanstack/react-router";
import { startConnect } from "../../../server/oauth.server";

export const Route = createFileRoute("/api/connect/start")({
  server: {
    handlers: {
      GET: ({ request }) => startConnect(request),
    },
  },
});
