import { createFileRoute, redirect } from "@tanstack/react-router";
import { Check } from "lucide-react";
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
                Patiom requests only the project, database, auth, and API-key scopes it
                needs. You can revoke access from your Supabase organization at any
                time.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between border-t pt-5">
            <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
              OAuth 2.0 · client_credentials
            </span>
            <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
              ES256 · 15 min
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
