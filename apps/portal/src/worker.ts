import entry from "@tanstack/react-start/server-entry";

/**
 * Auth-dependent HTML must never be cached. TanStack's default entry does not
 * set a cache policy, so a stale dashboard page can survive a deploy and show
 * an old route (for example /onboarding after login).
 */
export default {
  async fetch(request: Request): Promise<Response> {
    const response = await entry.fetch(request);
    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("text/html")) return response;

    const headers = new Headers(response.headers);
    headers.set("cache-control", "no-store, max-age=0");
    headers.set("vary", "cookie");
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
};
