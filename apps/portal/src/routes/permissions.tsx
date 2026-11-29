import { createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, Check, Database, Fingerprint, KeyRound, Lock, X } from "lucide-react";
import { Logo } from "@/components/logo";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/permissions")({
  component: PermissionsPage,
});

const scopes = [
  {
    icon: Database,
    scope: "Projects",
    access: "read",
    title: "See which projects you can connect",
    body: "Patiom only calls GET /v1/projects to list your projects and their metadata. It does not create, delete, pause, or change projects. If Supabase still shows Projects read+write, the OAuth app has the write half enabled; Patiom never uses it.",
  },
  {
    icon: Fingerprint,
    scope: "Database",
    access: "write",
    title: "Install the schema and manage clients",
    body: "Patiom runs the open-source patiom schema once, then calls its patiom_* functions when you create, rotate, or revoke a client. Its SQL only targets that schema; it does not copy or export application tables.",
    emphasis: true,
  },
  {
    icon: Lock,
    scope: "Auth",
    access: "write",
    title: "Add one Custom OIDC provider",
    body: "Patiom registers your project issuer so Supabase trusts the short-lived JWTs. It does not read users, passwords, sessions, or email templates.",
  },
  {
    icon: KeyRound,
    scope: "Secrets",
    access: "optional read",
    title: "Read the publishable key",
    body: "If granted, Patiom reads the publishable key automatically. If not, you paste it during setup. The publishable key is designed to be public. Patiom only reads the publishable entry; secret keys are never stored or used.",
  },
];

const never = [
  "Your database password",
  "Your service-role or secret key",
  "Your users' passwords or sessions",
  "Your application table data",
  "Your client secrets after the one-time display",
];

const stays = [
  "Client rows, hashes, and scopes",
  "The patiom schema and audit trail",
  "OIDC configuration and RLS policies",
  "The publishable key (safe to expose)",
];

function PermissionsPage() {
  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-6 sm:px-8">
        <a href="/login" aria-label="Patiom" className="flex items-center">
          <Logo className="h-5 w-auto text-foreground" />
        </a>
        <a
          href="/login"
          className="inline-flex items-center gap-2 rounded-full border bg-card px-4 py-2 text-sm font-medium transition hover:bg-muted"
        >
          <ArrowLeft className="size-4" />
          Back to sign in
        </a>
      </header>

      <main className="mx-auto w-full max-w-5xl px-5 pb-16 sm:px-8">
        <p className="eyebrow">Permissions</p>
        <h1 className="mt-3 max-w-3xl text-4xl font-medium leading-[1.05] tracking-[-0.04em] sm:text-5xl">
          What Patiom can access, and why.
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          The Supabase consent screen asks for broad-sounding access. Here is the exact
          grant, what each part is used for, and what Patiom never touches. You can
          revoke it from your Supabase organization at any time.
        </p>

        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          {scopes.map((item) => (
            <section
              key={item.scope}
              className={
                item.emphasis
                  ? "rounded-xl border border-warning/30 bg-warning-soft/40 p-5"
                  : "rounded-xl border bg-surface p-5"
              }
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="grid size-8 place-items-center rounded-full border bg-card">
                    <item.icon className="size-4 text-muted-foreground" />
                  </span>
                  <span className="text-sm font-medium">{item.scope}</span>
                </div>
                <Badge variant={item.emphasis ? "warning" : "outline"}>{item.access}</Badge>
              </div>
              <p className="mt-3 text-sm font-medium">{item.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.body}</p>
            </section>
          ))}
        </div>

        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <section className="rounded-xl border bg-surface p-5">
            <h2 className="text-base font-medium">Minimum useful grant</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              The dashboard needs these three scopes. Secrets read is optional; without
              it, Patiom asks you to paste the publishable key.
            </p>
            <pre className="mt-3 overflow-x-auto rounded-lg bg-night p-4 font-mono text-[11px] leading-relaxed text-white">{`projects:read
database:write
auth:write
secrets:read   # optional`}</pre>
          </section>

          <section className="rounded-xl border bg-surface p-5">
            <h2 className="text-base font-medium">Revoke anytime</h2>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              Supabase Dashboard → Organization Settings → OAuth Apps → Patiom →
              Revoke access.
            </p>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              Revoking stops Patiom from onboarding or managing projects. Existing
              machine clients keep working because their credentials and the issuer
              live in your project.
            </p>
          </section>
        </div>

        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <section className="rounded-xl border bg-surface p-5">
            <h2 className="text-base font-medium">We never request</h2>
            <ul className="mt-3 space-y-2">
              {never.map((item) => (
                <li key={item} className="flex items-start gap-2 text-xs text-muted-foreground">
                  <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-destructive/10">
                    <X className="size-2.5 text-destructive" />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-xl border bg-surface p-5">
            <h2 className="text-base font-medium">What stays in your project</h2>
            <ul className="mt-3 space-y-2">
              {stays.map((item) => (
                <li key={item} className="flex items-start gap-2 text-xs text-muted-foreground">
                  <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-signal-soft">
                    <Check className="size-2.5 text-signal" />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </section>
        </div>

        <section className="mt-6 rounded-xl border border-dashed bg-muted/40 p-5">
          <h2 className="text-base font-medium">Why database write?</h2>
          <p className="mt-2 max-w-3xl text-xs leading-relaxed text-muted-foreground">
            It is the broadest permission and the one worth scrutinising. Patiom uses it
            to run the schema migration and the security-definer RPCs that create,
            rotate, and revoke clients. The SQL is open source in{" "}
            <span className="font-mono text-[11px] text-foreground/75">
              packages/schema/sql
            </span>
            . Patiom does not copy or export application data. If you want to reduce the
            blast radius, use a dedicated Supabase project for Patiom-managed M2M
            clients, or use the CLI/PAT onboarding path and keep the dashboard for
            people who need it.
          </p>
        </section>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <a
            href="/login"
            className="inline-flex h-10 items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground"
          >
            Back to sign in
          </a>
          <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
            OAuth 2.0 · authorization code + PKCE
          </span>
          <a
            href="/docs"
            className="text-sm font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            Read the docs
          </a>
        </div>
      </main>
    </div>
  );
}
