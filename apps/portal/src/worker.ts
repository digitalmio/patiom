import entry from "@tanstack/react-start/server-entry";
import { refreshExpiringConnections } from "./server/connections.server";
import {
  OtpRateLimitError,
  releaseOtpSend,
  reserveOtpSend,
} from "./server/rate-limit.server";

const OTP_SEND_PATH = "/api/auth/email-otp/send-verification-otp";
const OTP_RESERVATION_HEADER = "x-patiom-otp-reservation";

interface RateLimitedRequest {
  request: Request;
  reservationId: string | null;
}

async function rateLimitOtpSend(request: Request): Promise<RateLimitedRequest | Response> {
  if (request.method !== "POST") return { request, reservationId: null };

  const url = new URL(request.url);
  if (url.pathname !== OTP_SEND_PATH) return { request, reservationId: null };

  let body: { email?: unknown; type?: unknown };
  try {
    body = (await request.clone().json()) as { email?: unknown; type?: unknown };
  } catch {
    return { request, reservationId: null };
  }

  if (body.type !== "sign-in" || typeof body.email !== "string") {
    return { request, reservationId: null };
  }

  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip =
    request.headers.get("cf-connecting-ip")?.trim() || forwarded || null;

  try {
    const reservationId = await reserveOtpSend({ email: body.email, ip });
    const headers = new Headers(request.headers);
    headers.set(OTP_RESERVATION_HEADER, reservationId);
    return {
      request: new Request(request, { headers }),
      reservationId,
    };
  } catch (error) {
    if (error instanceof OtpRateLimitError) {
      return new Response(JSON.stringify({ message: error.message }), {
        status: error.statusCode,
        headers: {
          "content-type": "application/json",
          "cache-control": "no-store",
        },
      });
    }
    throw error;
  }
}

/**
 * Auth-dependent HTML must never be cached. TanStack's default entry does not
 * set a cache policy, so a stale dashboard page can survive a deploy and show
 * an old route (for example /onboarding after login).
 *
 * The same wrapper reserves an email-send quota before Better Auth runs, so
 * login-code limits are enforced in the request path rather than in a
 * waitUntil background task.
 */
export default {
  async scheduled(
    _controller: unknown,
    _env: unknown,
    ctx: { waitUntil(promise: Promise<unknown>): void },
  ): Promise<void> {
    ctx.waitUntil(
      refreshExpiringConnections().catch((error) => {
        console.error(
          JSON.stringify({
            event: "connection_refresh_cron_failed",
            message: error instanceof Error ? error.message : String(error),
          }),
        );
      }),
    );
  },

  async fetch(request: Request): Promise<Response> {
    const limited = await rateLimitOtpSend(request);
    if (limited instanceof Response) return limited;

    const response = await entry.fetch(limited.request);
    if (limited.reservationId && response.status >= 400) {
      await releaseOtpSend(limited.reservationId).catch(() => undefined);
    }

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
