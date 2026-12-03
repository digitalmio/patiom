import { createFileRoute, redirect } from "@tanstack/react-router";
import { ArrowLeft, Check, Loader2, Mail } from "lucide-react";
import { useState, type FormEvent } from "react";
import { DnaPattern } from "@/components/dna-pattern";
import { Logo } from "@/components/logo";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { getSession } from "@/server/auth";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>) => ({
    error: typeof search.error === "string" ? search.error : undefined,
  }),
  beforeLoad: async () => {
    const session = await getSession();
    if (session) throw redirect({ to: "/" });
  },
  component: LoginPage,
});

const points = [
  "Per-customer API keys, no proxy in the request path",
  "Short-lived ES256 JWTs, refreshed at the token endpoint",
  "Supabase RLS stays the source of truth",
];

function GithubMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 fill-current">
      <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.42c.58.1.79-.25.79-.56v-2.17c-3.2.7-3.88-1.36-3.88-1.36-.53-1.33-1.29-1.69-1.29-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.23-1.28-5.23-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11 11 0 0 1 5.79 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" />
    </svg>
  );
}

function LoginPage() {
  const { error: initialError } = Route.useSearch();
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [emailPending, setEmailPending] = useState(false);
  const [verifyPending, setVerifyPending] = useState(false);
  const [githubPending, setGithubPending] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [info, setInfo] = useState<string | null>(null);
  const busy = emailPending || verifyPending || githubPending;

  async function sendCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEmailPending(true);
    setError(null);
    setInfo(null);
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({
        email: email.trim(),
        type: "sign-in",
      });
      if (result.error) {
        setError(result.error.message ?? "Could not send the login code.");
        return;
      }
      setStep("code");
      setInfo(`We sent a 6-digit code to ${email.trim()}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send the login code.");
    } finally {
      setEmailPending(false);
    }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setVerifyPending(true);
    setError(null);
    try {
      const result = await authClient.signIn.emailOtp({
        email: email.trim(),
        otp: otp.trim(),
      });
      if (result.error) {
        setError(result.error.message ?? "That code did not work.");
        return;
      }
      window.location.assign("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "That code did not work.");
    } finally {
      setVerifyPending(false);
    }
  }

  async function continueWithGithub() {
    setGithubPending(true);
    setError(null);
    try {
      const result = await authClient.signIn.social({
        provider: "github",
        callbackURL: "/",
      });
      if (result?.error) {
        setError(result.error.message ?? "Could not start GitHub sign-in.");
        setGithubPending(false);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start GitHub sign-in.");
      setGithubPending(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-3 sm:p-5 lg:p-8">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-xl border bg-surface shadow-[0_32px_80px_-56px_rgba(34,34,33,0.45)] lg:grid-cols-[minmax(0,1fr)_minmax(0,0.92fr)]">
        <div className="flex flex-col p-7 sm:p-10 lg:p-12">
          <Logo className="h-5 w-auto text-foreground" />

          <div className="mx-auto my-auto w-full max-w-sm py-12">
            <p className="eyebrow">Console</p>
            <h1 className="mt-3 text-3xl font-medium leading-[1.08] tracking-[-0.035em]">
              Log in to Patiom
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Use your email or GitHub. Connecting Supabase is a separate step, so one
              account can manage several organizations.
            </p>

            <div className="mt-8 space-y-3">
              {error ? (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}
              {info ? (
                <Alert>
                  <AlertDescription>{info}</AlertDescription>
                </Alert>
              ) : null}

              {step === "email" ? (
                <form className="space-y-3" onSubmit={sendCode}>
                  <div className="space-y-2">
                    <Label htmlFor="login-email">Email</Label>
                    <Input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      placeholder="you@company.com"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      required
                    />
                  </div>
                  <Button type="submit" className="h-11 w-full" disabled={busy}>
                    {emailPending ? <Loader2 className="animate-spin" /> : <Mail />}
                    Email me a login code
                  </Button>
                </form>
              ) : (
                <form className="space-y-3" onSubmit={verifyCode}>
                  <div className="space-y-2">
                    <Label htmlFor="login-otp">Login code</Label>
                    <Input
                      id="login-otp"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      placeholder="123456"
                      value={otp}
                      onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                      className="font-mono text-lg tracking-[0.3em]"
                      required
                    />
                  </div>
                  <Button type="submit" className="h-11 w-full" disabled={busy}>
                    {verifyPending ? <Loader2 className="animate-spin" /> : null}
                    Verify and log in
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full"
                    onClick={() => {
                      setStep("email");
                      setOtp("");
                      setError(null);
                      setInfo(null);
                    }}
                    disabled={busy}
                  >
                    <ArrowLeft />
                    Use a different email
                  </Button>
                </form>
              )}

              <div className="flex items-center gap-3 py-1">
                <span className="h-px flex-1 bg-border" />
                <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                  or
                </span>
                <span className="h-px flex-1 bg-border" />
              </div>

              <Button
                type="button"
                variant="outline"
                className="h-11 w-full"
                onClick={continueWithGithub}
                disabled={busy}
              >
                {githubPending ? <Loader2 className="animate-spin" /> : <GithubMark />}
                Continue with GitHub
              </Button>
            </div>
          </div>

          <div className="flex items-center justify-between border-t pt-5">
            <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
              OAuth 2.0 · client_credentials
            </span>
            <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
              ES256 · configurable
            </span>
          </div>
        </div>

        <div className="relative hidden overflow-hidden bg-night lg:block">
          <DnaPattern
            tone="dark"
            className="opacity-[0.12] [mask-image:radial-gradient(ellipse_at_center,black_25%,transparent_80%)]"
          />
          <div className="relative z-10 flex h-full flex-col justify-between p-10">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/45">
              Patiom Console
            </p>

            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/45">
                Machine identity
              </p>
              <h2 className="mt-4 max-w-sm text-[2rem] font-medium leading-[1.08] tracking-[-0.035em] text-primary-foreground">
                API keys for machines, RLS for the database.
              </h2>
              <ul className="mt-8 space-y-3">
                {points.map((point) => (
                  <li
                    key={point}
                    className="flex items-start gap-2.5 text-[13px] leading-relaxed text-white/70"
                  >
                    <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border border-white/20">
                      <Check className="size-2.5 text-white/80" />
                    </span>
                    {point}
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex items-center justify-between border-t border-white/15 pt-5">
              <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-white/40">
                Direct to Supabase
              </span>
              <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-white/40">
                No proxy
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
