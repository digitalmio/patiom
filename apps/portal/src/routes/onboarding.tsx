import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Check, Database, ExternalLink, KeyRound, Loader2, RefreshCw } from "lucide-react";
import { useState, type FormEvent } from "react";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { completeOnboarding, getProjects, onboardProject } from "@/server/projects";
import type { ProjectSummary } from "@/server/types";

export const Route = createFileRoute("/onboarding")({
  loader: async () => {
    const projects = await getProjects();
    return { projects };
  },
  component: OnboardingPage,
});

function OnboardingPage() {
  const { session } = Route.useRouteContext();
  const { projects } = Route.useLoaderData();
  const router = useRouter();
  const [pendingRef, setPendingRef] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [keyRequest, setKeyRequest] = useState<{ ref: string; issuer: string } | null>(null);
  const [keyValue, setKeyValue] = useState("");
  const [keyPending, setKeyPending] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);

  if (!session) return null;

  const connected = projects.filter((project) => project.registered);
  const available = projects.filter((project) => !project.registered);

  async function setup(ref: string) {
    setPendingRef(ref);
    setError(null);
    try {
      const result = await onboardProject({ data: { ref } });
      if (result.needsPublishableKey) {
        setKeyRequest({ ref, issuer: result.issuer });
        setKeyValue("");
        setKeyError(null);
        return;
      }
      await router.invalidate();
      await router.navigate({ to: "/projects/$ref", params: { ref } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not connect that project.");
    } finally {
      setPendingRef(null);
    }
  }

  function projectRow(project: ProjectSummary) {
    return (
      <li
        key={project.ref}
        className="flex flex-col gap-3 border-b border-border/70 px-1 py-4 sm:flex-row sm:items-center sm:gap-4"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-sm font-medium">{project.name}</p>
            <Badge variant={project.registered ? "success" : "outline"}>
              {project.registered ? "connected" : project.status.toLowerCase()}
            </Badge>
          </div>
          <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground">
            {project.ref}
            {project.region ? ` · ${project.region}` : ""}
          </p>
        </div>
        {project.registered ? (
          <Button variant="outline" size="sm" asChild>
            <Link to="/projects/$ref" params={{ ref: project.ref }}>
              Open
              <ArrowRight />
            </Link>
          </Button>
        ) : (
          <Button
            size="sm"
            onClick={() => setup(project.ref)}
            disabled={pendingRef !== null}
          >
            {pendingRef === project.ref ? <Loader2 className="animate-spin" /> : <Check />}
            Set up
          </Button>
        )}
      </li>
    );
  }

  async function finish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!keyRequest) return;
    setKeyPending(true);
    setKeyError(null);
    try {
      await completeOnboarding({
        data: { ref: keyRequest.ref, publishableKey: keyValue },
      });
      const ref = keyRequest.ref;
      setKeyRequest(null);
      await router.invalidate();
      await router.navigate({ to: "/projects/$ref", params: { ref } });
    } catch (cause) {
      setKeyError(cause instanceof Error ? cause.message : "Could not validate that key.");
    } finally {
      setKeyPending(false);
    }
  }

  return (
    <AppShell session={session}>
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            Projects
          </Link>
          <Button variant="ghost" size="sm" onClick={() => router.invalidate()}>
            <RefreshCw />
            Refresh
          </Button>
        </div>

        <p className="eyebrow">{connected.length > 0 ? "Projects" : "Onboarding"}</p>
        <h1 className="mt-3 text-3xl font-medium tracking-[-0.035em] sm:text-4xl">
          {connected.length > 0 ? "Connect another project" : "Connect a Supabase project"}
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          {connected.length > 0
            ? "You already have a connected project. Add another Supabase project, or head back to your projects."
            : "Patiom installs one schema into your project, registers a custom OIDC issuer, and connects the publishable key. Clients and secrets stay in your Supabase database."}
        </p>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {[
            ["Install schema", "patiom.* tables and RPCs"],
            ["Add OIDC issuer", "Supabase Custom OIDC provider"],
            ["Issue keys", "Per-customer client credentials"],
          ].map(([title, body], index) => (
            <div key={title} className="rounded-lg border bg-surface px-4 py-3">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                0{index + 1}
              </p>
              <p className="mt-1 text-sm font-medium">{title}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{body}</p>
            </div>
          ))}
        </div>

        {error ? (
          <Alert variant="destructive" className="mt-6">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {pendingRef ? (
          <div className="mt-6 flex items-start gap-3 rounded-lg border border-signal-ring bg-signal-soft/60 px-4 py-3">
            <Loader2 className="mt-0.5 size-4 animate-spin text-signal" />
            <div>
              <p className="text-sm font-medium text-success-foreground">
                Setting up {pendingRef}
              </p>
              <p className="mt-0.5 text-xs text-success-foreground/80">
                Installing schema and adding the OIDC provider. This usually takes a few
                seconds.
              </p>
            </div>
          </div>
        ) : null}

        {keyRequest ? (
          <Card className="mt-6 border-signal-ring bg-surface">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <KeyRound className="size-4 text-signal" />
                One last step: the publishable key
              </CardTitle>
              <CardDescription>
                The schema and OIDC provider are installed for{" "}
                <span className="font-mono text-[11px]">{keyRequest.ref}</span>. Paste the
                project&apos;s publishable key so the token endpoint can call Supabase.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form className="space-y-3" onSubmit={finish}>
                <div className="space-y-2">
                  <Label htmlFor="publishable-key">Publishable key</Label>
                  <Input
                    id="publishable-key"
                    value={keyValue}
                    onChange={(event) => setKeyValue(event.target.value)}
                    placeholder="sb_publishable_..."
                    autoComplete="off"
                    spellCheck={false}
                    className="font-mono text-xs"
                    required
                  />
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Supabase Dashboard → Project Settings → API Keys → Publishable key.
                    Never paste the secret or service-role key.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="submit" disabled={keyPending}>
                    {keyPending ? "Validating…" : "Finish setup"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setKeyRequest(null);
                      setKeyError(null);
                    }}
                    disabled={keyPending}
                  >
                    Cancel
                  </Button>
                  <Button variant="ghost" asChild>
                    <a
                      href={`https://supabase.com/dashboard/project/${keyRequest.ref}/settings/api-keys`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open API settings
                      <ExternalLink />
                    </a>
                  </Button>
                </div>
                {keyError ? <p className="text-sm text-destructive">{keyError}</p> : null}
              </form>
            </CardContent>
          </Card>
        ) : null}

        {connected.length > 0 ? (
          <section className="mt-8">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-medium tracking-[-0.02em]">Connected</h2>
              <p className="text-xs text-muted-foreground">
                {connected.length} project{connected.length === 1 ? "" : "s"}
              </p>
            </div>
            <ul className="mt-3 border-t border-border/70">
              {connected.map((project) => projectRow(project))}
            </ul>
          </section>
        ) : null}

        {available.length > 0 ? (
          <section className="mt-8">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-medium tracking-[-0.02em]">Available to connect</h2>
              <p className="text-xs text-muted-foreground">
                {available.length} project{available.length === 1 ? "" : "s"}
              </p>
            </div>
            <ul className="mt-3 border-t border-border/70">
              {available.map((project) => projectRow(project))}
            </ul>
          </section>
        ) : null}

        {available.length === 0 && projects.length > 0 ? (
          <Card className="mt-8">
            <CardContent className="flex flex-col items-start gap-4 px-6 py-6 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-medium">
                  All your Supabase projects are connected
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Create another project in Supabase, then refresh this page.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" asChild>
                  <a
                    href="https://supabase.com/dashboard/projects"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open Supabase
                    <ExternalLink />
                  </a>
                </Button>
                <Button variant="ghost" size="sm" onClick={() => router.invalidate()}>
                  <RefreshCw />
                  Refresh
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {projects.length === 0 ? (
          <Card className="mt-8">
            <CardContent className="flex flex-col items-start gap-4 px-6 py-8">
              <span className="grid size-10 place-items-center rounded-full border bg-surface">
                <Database className="size-4 text-muted-foreground" />
              </span>
              <div>
                <p className="text-sm font-medium">No Supabase projects found</p>
                <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted-foreground">
                  Create a project in the Supabase dashboard, then refresh this page.
                </p>
              </div>
              <Button asChild>
                <a
                  href="https://supabase.com/dashboard/projects"
                  target="_blank"
                  rel="noreferrer"
                >
                  Open Supabase
                  <ExternalLink />
                </a>
              </Button>
            </CardContent>
          </Card>
        ) : null}

        <p className="mt-8 text-xs leading-relaxed text-muted-foreground">
          Setup uses the Supabase Management API with your OAuth grant. It needs
          Projects read, Database write, and Auth write. Secrets read is optional; without
          it, you&apos;ll paste the publishable key. You can revoke access from your
          Supabase organization at any time.
        </p>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          Prefer to run the SQL yourself?{" "}
          <Link
            to="/docs/connect"
            hash="manual-setup"
            className="font-medium text-foreground underline underline-offset-4"
          >
            Read the manual setup guide
          </Link>
          .
        </p>
      </div>
    </AppShell>
  );
}
