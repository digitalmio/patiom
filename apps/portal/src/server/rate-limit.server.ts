import "@tanstack/react-start/server-only";
import { portalEnv } from "./runtime.server";

interface Limit {
  bucket: string;
  windowMs: number;
  max: number;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function db() {
  return portalEnv().CONTROL_DB;
}

async function bucketHash(prefix: string, value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${prefix}:${value.trim().toLowerCase()}`),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  )
    .join("")
    .slice(0, 32);
}

function envLimit(name: "OTP_HOURLY_LIMIT" | "OTP_DAILY_LIMIT", fallback: number): number {
  const raw = Number(portalEnv()[name]);
  return Number.isFinite(raw) && raw > 0 ? Math.trunc(raw) : fallback;
}

function tooManyRequests(): OtpRateLimitError {
  return new OtpRateLimitError();
}

export class OtpRateLimitError extends Error {
  readonly statusCode = 429;

  constructor() {
    super("Too many login codes requested. Wait a minute and try again.");
    this.name = "OtpRateLimitError";
  }
}

/**
 * Reserves an OTP send across every limit bucket. The insert is conditional in
 * SQL, so parallel requests cannot all pass a check-then-insert race. On a
 * partial reservation the rows are removed by request id before throwing.
 */
export async function reserveOtpSend(input: {
  email: string;
  ip?: string | null;
}): Promise<string> {
  const now = Date.now();
  const emailKey = await bucketHash("email", input.email);
  const limits: Limit[] = [
    { bucket: `email-minute:${emailKey}`, windowMs: MINUTE, max: 1 },
    { bucket: `email-hour:${emailKey}`, windowMs: HOUR, max: 5 },
    { bucket: `email-day:${emailKey}`, windowMs: DAY, max: 10 },
    {
      bucket: "global-hour",
      windowMs: HOUR,
      max: envLimit("OTP_HOURLY_LIMIT", 200),
    },
    {
      bucket: "global-day",
      windowMs: DAY,
      max: envLimit("OTP_DAILY_LIMIT", 1000),
    },
  ];

  if (input.ip) {
    const ipKey = await bucketHash("ip", input.ip);
    limits.push(
      { bucket: `ip-hour:${ipKey}`, windowMs: HOUR, max: 50 },
      { bucket: `ip-day:${ipKey}`, windowMs: DAY, max: 100 },
    );
  }

  const id = crypto.randomUUID();
  const results = await db().batch(
    limits.map((limit) =>
      db()
        .prepare(
          `insert into auth_otp_sends (id, bucket, created_at)
           select ?1, ?2, ?3
           where (
             select count(*) from auth_otp_sends
             where bucket = ?2 and created_at > ?4
           ) < ?5`,
        )
        .bind(id, limit.bucket, now, now - limit.windowMs, limit.max),
    ),
  );

  if (results.some((result) => Number(result.meta?.changes ?? 0) === 0)) {
    await releaseOtpSend(id).catch(() => undefined);
    throw tooManyRequests();
  }

  // At most ~2000 rows/day at the default global cap. Clean up opportunistically
  // so the table stays small without adding a cron trigger.
  if (Math.random() < 0.05) {
    await db()
      .prepare(`delete from auth_otp_sends where created_at < ?1`)
      .bind(now - 2 * DAY)
      .run()
      .catch(() => undefined);
  }

  return id;
}

/** Releases a reservation when the email could not be sent. */
export async function releaseOtpSend(id: string): Promise<void> {
  await db()
    .prepare(`delete from auth_otp_sends where id = ?1`)
    .bind(id)
    .run();
}
