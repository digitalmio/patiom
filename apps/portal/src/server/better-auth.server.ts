import "@tanstack/react-start/server-only";
import { betterAuth } from "better-auth";
import { emailOTP } from "better-auth/plugins";
import { portalEnv } from "./runtime.server";
import { releaseOtpSend } from "./rate-limit.server";

const OTP_RESERVATION_HEADER = "x-patiom-otp-reservation";

type AuthInstance = ReturnType<typeof betterAuth>;

let instance: AuthInstance | null = null;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function sendLoginCode(
  email: string,
  otp: string,
  headers: Headers | null,
): Promise<void> {
  const env = portalEnv();
  const reservationId = headers?.get(OTP_RESERVATION_HEADER) ?? null;

  if (env.AUTH_DEV_OTP === "1") {
    console.log(JSON.stringify({ event: "auth_dev_otp", email, otp }));
    return;
  }

  if (!env.EMAIL) {
    if (reservationId) await releaseOtpSend(reservationId).catch(() => undefined);
    throw new Error("The EMAIL binding is not configured.");
  }

  const from = env.AUTH_EMAIL_FROM;
  const name = env.AUTH_EMAIL_NAME ?? "Patiom";
  const safeOtp = escapeHtml(otp);

  let response;
  try {
    response = await env.EMAIL.send({
      to: email,
      from: { email: from, name },
      subject: `${otp} is your Patiom login code`,
      text: [
        `Your Patiom login code is ${otp}.`,
        "",
        "It expires in 5 minutes. If you did not request it, you can ignore this email.",
      ].join("\n"),
      html: [
        '<div style="font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5;color:#1c1c1a;max-width:480px">',
        '<p style="font-size:14px;color:#666">Patiom</p>',
        '<p style="font-size:15px">Your login code is:</p>',
        `<p style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:30px;letter-spacing:0.22em;font-weight:600;margin:18px 0">${safeOtp}</p>`,
        '<p style="font-size:13px;color:#666">It expires in 5 minutes. If you did not request it, you can ignore this email.</p>',
        "</div>",
      ].join(""),
    });
  } catch (error) {
    if (reservationId) await releaseOtpSend(reservationId).catch(() => undefined);
    throw error;
  }

  console.log(
    JSON.stringify({ event: "auth_otp_sent", messageId: response.messageId }),
  );
}

export function getAuth(): AuthInstance {
  if (instance) return instance;

  const env = portalEnv();
  const auth = betterAuth({
    appName: "Patiom",
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: env.CONTROL_DB,
    telemetry: { enabled: false },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
    },
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ["github"],
      },
    },
    socialProviders: {
      github: {
        clientId: env.GITHUB_CLIENT_ID,
        clientSecret: env.GITHUB_CLIENT_SECRET,
      },
    },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: 60 * 5,
        storeOTP: "hashed",
        async sendVerificationOTP({ email, otp, type }, ctx) {
          if (type === "sign-in") {
            await sendLoginCode(
              email,
              otp,
              ctx?.request?.headers ?? ctx?.headers ?? null,
            );
          }
        },
      }),
    ],
    trustedOrigins: [env.BETTER_AUTH_URL],
  });

  instance = auth as unknown as AuthInstance;
  return instance;
}
