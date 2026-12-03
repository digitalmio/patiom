import { useRouter } from "@tanstack/react-router";
import { ArrowRight, Check, Database, ExternalLink, KeyRound, Loader2, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { completeOnboarding, onboardProject } from "@/server/projects";
import type { ProjectSummary } from "@/server/types";

export function ConnectProjectDialog({
  projects,
  hasConnection,
  open,
  onOpenChange,
}: {
  projects: ProjectSummary[];
  hasConnection: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [pendingRef, setPendingRef] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [keyRequest, setKeyRequest] = useState<{ ref: string; issuer: string } | null>(null);
  const [keyValue, setKeyValue] = useState("");
  const [keyPending, setKeyPending] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);

  const available = projects.filter((project) => !project.registered);
  const connected = projects.filter((project) => project.registered);

  function close() {
    if (pendingRef || keyPending) return;
    setKeyRequest(null);
    setKeyValue("");
    setError(null);
    setKeyError(null);
    onOpenChange(false);
  }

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
      onOpenChange(false);
      await router.invalidate();
      await router.navigate({ to: "/projects/$ref", params: { ref } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not connect that project.");
    } finally {
      setPendingRef(null);
    }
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
      onOpenChange(false);
      await router.invalidate();
      await router.navigate({ to: "/projects/$ref", params: { ref } });
    } catch (cause) {
      setKeyError(cause instanceof Error ? cause.message : "Could not validate that key.");
    } finally {
      setKeyPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Connect a Supabase project</DialogTitle>
          <DialogDescription>
            Install the patiom schema, add the OIDC provider, and connect the publishable
            key. Existing clients stay in your Supabase database.
          </DialogDescription>
        </DialogHeader>

        {error ? <p className="text-sm text-destructive">{error}</p> : null}

        {keyRequest ? (
          <form className="space-y-3 rounded-lg border border-signal-ring bg-signal-soft/40 p-4" onSubmit={finish}>
            <div className="flex items-center gap-2">
              <KeyRound className="size-4 text-signal" />
              <p className="text-sm font-medium">Paste the publishable key</p>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Installed for <span className="font-mono">{keyRequest.ref}</span>. Supabase
              Dashboard → Project Settings → API Keys → Publishable key.
            </p>
            <div className="space-y-2">
              <Label htmlFor="dialog-publishable-key">Publishable key</Label>
              <Input
                id="dialog-publishable-key"
                value={keyValue}
                onChange={(event) => setKeyValue(event.target.value)}
                placeholder="sb_publishable_..."
                autoComplete="off"
                spellCheck={false}
                className="font-mono text-xs"
                required
              />
            </div>
            {keyError ? <p className="text-sm text-destructive">{keyError}</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" disabled={keyPending}>
                {keyPending ? "Validating…" : "Finish setup"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setKeyRequest(null)}
                disabled={keyPending}
              >
                Cancel
              </Button>
              <Button variant="ghost" size="sm" asChild>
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
          </form>
        ) : !hasConnection ? (
          <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed bg-muted/40 p-5">
            <Database className="size-4 text-muted-foreground" />
            <div>
              <p className="text-sm font-medium">Connect your Supabase account</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Patiom needs permission to list your Supabase projects. You can connect
                more than one organization later.
              </p>
            </div>
            <Button asChild>
              <a href="/api/connect/start">
                Connect Supabase
                <ArrowRight />
              </a>
            </Button>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Setup uses Projects read, Database write, and Auth write. Secrets read is
              optional; without it, you&apos;ll paste the publishable key.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {available.length > 0 ? (
              <section>
                <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                  Available to connect
                </p>
                <ul className="mt-2 border-t border-border/70">
                  {available.map((project) => (
                    <li
                      key={project.ref}
                      className="flex items-center gap-3 border-b border-border/70 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-medium">{project.name}</p>
                          <Badge variant="outline">{project.status.toLowerCase()}</Badge>
                        </div>
                        <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                          {project.ref}
                          {project.region ? ` · ${project.region}` : ""}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        onClick={() => setup(project.ref)}
                        disabled={pendingRef !== null}
                      >
                        {pendingRef === project.ref ? (
                          <Loader2 className="animate-spin" />
                        ) : (
                          <Plus />
                        )}
                        Set up
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : (
              <div className="rounded-lg border border-dashed bg-muted/40 p-4">
                <p className="text-sm font-medium">All your Supabase projects are connected</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Create another project in Supabase, then refresh this page.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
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
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => router.invalidate()}
                    disabled={pendingRef !== null}
                  >
                    Refresh
                  </Button>
                </div>
              </div>
            )}

            {connected.length > 0 ? (
              <section>
                <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                  Connected
                </p>
                <ul className="mt-2 border-t border-border/70">
                  {connected.map((project) => (
                    <li
                      key={project.ref}
                      className="flex items-center gap-3 border-b border-border/70 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-medium">{project.name}</p>
                          <Badge variant="success">connected</Badge>
                        </div>
                        <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                          {project.ref}
                        </p>
                      </div>
                      <Button variant="outline" size="sm" asChild>
                        <a
                          href={`/projects/${project.ref}`}
                          onClick={() => onOpenChange(false)}
                        >
                          Open
                          <ArrowRight />
                        </a>
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {projects.length === 0 ? (
              <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed bg-muted/40 p-4">
                <Database className="size-4 text-muted-foreground" />
                <div>
                  <p className="text-sm font-medium">No Supabase projects found</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Create a project in Supabase, then refresh this page.
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" asChild>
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
                    Refresh
                  </Button>
                </div>
              </div>
            ) : null}

            <p className="text-xs leading-relaxed text-muted-foreground">
              Setup uses Projects read, Database write, and Auth write. Secrets read is
              optional; without it, you&apos;ll paste the publishable key.
            </p>
            <p className="border-t pt-3 text-xs leading-relaxed text-muted-foreground">
              Need another Supabase organization?{" "}
              <a
                href="/api/connect/start"
                className="font-medium text-foreground underline underline-offset-4"
              >
                Connect it
              </a>
              .
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
