import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { ArrowRight, Check, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { DnaPattern } from "@/components/dna-pattern";
import { Logo } from "@/components/logo";
import { SupabaseMark } from "@/components/supabase-mark";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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

function ScopeRow({
  scope,
  access,
  children,
}: {
  scope: string;
  access: string;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-foreground/80">{scope}</span>
        <span className="font-mono text-[9px] uppercase tracking-[0.12em]">{access}</span>
      </div>
      <p className="mt-1">{children}</p>
    </div>
  );
}

const points = [
  "Per-customer API keys, no proxy in the request path",
  "Short-lived ES256 JWTs, refreshed at the token endpoint",
  "Supabase RLS stays the source of truth",
];

function LoginPage() {
  const { error } = Route.useSearch();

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
              Connect your Supabase account to install the data plane and manage API
              clients.
            </p>

            <div className="mt-8 space-y-3">
              {error ? (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}
              <Button className="h-11 w-full" asChild>
                <a href="/api/auth/start">
                  <SupabaseMark />
                  Continue with Supabase
                </a>
              </Button>
              <p className="text-center text-xs leading-relaxed text-muted-foreground">
                Patiom asks for the minimum it needs to install the schema, add the
                issuer, and manage clients.
              </p>

              <details className="group rounded-lg border bg-card/70">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-left text-xs font-medium text-foreground/80">
                  See what access we need and why
                  <ChevronDown className="size-3.5 shrink-0 text-muted-foreground transition group-open:rotate-180" />
                </summary>
                <div className="space-y-3 border-t px-3 py-3 text-xs leading-relaxed text-muted-foreground">
                  <ScopeRow scope="Projects" access="read">
                    List your Supabase projects so you can pick one. Patiom only calls
                    GET /v1/projects; it does not create, delete, or change projects. If
                    the consent screen shows read+write, the write half is unused.
                  </ScopeRow>
                  <ScopeRow scope="Database" access="write">
                    Install the open-source{" "}
                    <span className="font-mono text-[11px] text-foreground/75">patiom</span>{" "}
                    schema once and call its functions when you create, rotate, or
                    revoke a client. Its SQL only targets that schema; it does not
                    copy or export application tables.
                  </ScopeRow>
                  <ScopeRow scope="Auth" access="write">
                    Add one Custom OIDC provider so Supabase trusts Patiom&apos;s
                    short-lived JWTs. Patiom does not read users, passwords, or sessions.
                  </ScopeRow>
                  <ScopeRow scope="Secrets" access="optional read">
                    Read the project&apos;s publishable key. If you don&apos;t grant it,
                    Patiom asks you to paste the key during setup. It only reads the
                    publishable entry; secret keys are never stored or used.
                  </ScopeRow>
                  <p className="border-t pt-2.5">
                    We never ask for your database password, service-role key, or user
                    passwords. Client secrets are generated in your database and never
                    stored by Patiom.
                  </p>
                  <Link
                    to="/permissions"
                    className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4"
                  >
                    Full permission notes
                    <ArrowRight className="size-3" />
                  </Link>
                  <span className="mx-2 text-border">·</span>
                  <a
                    href="/docs"
                    className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4"
                  >
                    Read the docs
                  </a>
                </div>
              </details>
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
