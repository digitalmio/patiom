import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Fingerprint, KeyRound, Loader2, Plus, RefreshCw, Search, Trash2, UserRound } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { OneTimeSecret } from "@/components/one-time-secret";
import { useProject } from "@/components/project-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient, revokeClient, rotateClient, searchProjectUsers } from "@/server/clients";
import type { SupabaseAuthUser } from "@/server/types";

export const Route = createFileRoute("/projects/$ref/clients")({
  component: ClientsPage,
});

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function ClientsPage() {
  const detail = useProject();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [secret, setSecret] = useState<{ label: string; value: string } | null>(null);
  const [userQuery, setUserQuery] = useState("");
  const [users, setUsers] = useState<SupabaseAuthUser[]>([]);
  const [selectedUser, setSelectedUser] = useState<SupabaseAuthUser | null>(null);
  const [userPending, setUserPending] = useState(false);
  const [userError, setUserError] = useState<string | null>(null);

  function openCreate() {
    setError(null);
    setUserQuery("");
    setUsers([]);
    setSelectedUser(null);
    setUserError(null);
    setOpen(true);
  }

  useEffect(() => {
    if (!open || selectedUser) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setUserPending(true);
      setUserError(null);
      try {
        const results = await searchProjectUsers({
          data: { ref: detail.ref, query: userQuery },
        });
        if (!cancelled) setUsers(results);
      } catch (cause) {
        if (!cancelled) {
          setUsers([]);
          setUserError(
            cause instanceof Error ? cause.message : "Could not load Supabase users.",
          );
        }
      } finally {
        if (!cancelled) setUserPending(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, selectedUser, userQuery, detail.ref]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true);
    setError(null);
    try {
      const subjectUserId = String(data.get("subjectUserId") ?? "");
      if (!subjectUserId) {
        setError("Choose the Supabase user this client should act as.");
        return;
      }
      const result = await createClient({
        data: {
          ref: detail.ref,
          name: String(data.get("name") ?? ""),
          scopes: String(data.get("scopes") ?? ""),
          subjectUserId,
        },
      });
      setSecret({
        label: `Client secret · ${result.clientId}`,
        value: result.clientSecret,
      });
      form.reset();
      setSelectedUser(null);
      setOpen(false);
      await router.invalidate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the client.");
    } finally {
      setPending(false);
    }
  }

  async function rotate(id: string) {
    setBusyId(id);
    setError(null);
    try {
      const result = await rotateClient({ data: { ref: detail.ref, id } });
      setSecret({
        label: `New client secret · ${result.clientId}`,
        value: result.clientSecret,
      });
      await router.invalidate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not rotate the client.");
    } finally {
      setBusyId(null);
    }
  }

  async function revoke(id: string) {
    if (!window.confirm("Revoke this client? Existing tokens keep working until they expire.")) {
      return;
    }
    setBusyId(id);
    setError(null);
    try {
      await revokeClient({ data: { ref: detail.ref, id } });
      await router.invalidate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not revoke the client.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      {secret ? (
        <OneTimeSecret
          label={secret.label}
          value={secret.value}
          onDismiss={() => setSecret(null)}
        />
      ) : null}

      <section>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-xl font-medium tracking-[-0.025em]">API clients</h2>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              Each client authenticates at the token endpoint with
              <span className="mx-1 font-mono text-[11px]">client_credentials</span>
              and receives a short-lived Supabase JWT.
            </p>
          </div>
          <Button className="self-start" onClick={openCreate}>
            <Plus />
            New client
          </Button>
        </div>

        {error ? <p className="mt-4 text-sm text-destructive">{error}</p> : null}

        {detail.clients.length === 0 ? (
          <div className="mt-6 flex flex-col items-center gap-3 border-y border-border/70 py-14 text-center">
            <KeyRound className="size-5 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">No API clients yet.</p>
            <Button variant="outline" size="sm" onClick={openCreate}>
              <Plus />
              Create the first one
            </Button>
          </div>
        ) : (
          <ul className="mt-6 border-t border-border/70">
            {detail.clients.map((client) => (
              <li
                key={client.id}
                className="group flex flex-col gap-3 border-b border-border/70 px-3 py-4 transition-colors hover:bg-foreground/[0.035] sm:flex-row sm:items-center sm:gap-5 sm:px-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-medium">{client.name}</p>
                    <Badge variant={client.revokedAt ? "outline" : "success"}>
                      {client.revokedAt ? "revoked" : "active"}
                    </Badge>
                  </div>
                  <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground">
                    {client.id}
                  </p>
                  <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground">
                    {client.scopes.join(" ") || "no scopes"}
                  </p>
                  <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                    {client.useCount.toLocaleString()} token
                    {client.useCount === 1 ? "" : "s"} issued
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs text-muted-foreground sm:w-56 sm:shrink-0">
                  <div>
                    <p className="font-mono text-[9px] uppercase tracking-[0.12em]">Created</p>
                    <p className="mt-0.5">{formatDate(client.createdAt)}</p>
                  </div>
                  <div>
                    <p className="font-mono text-[9px] uppercase tracking-[0.12em]">Last used</p>
                    <p className="mt-0.5">{formatDate(client.lastUsedAt)}</p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {!client.revokedAt ? (
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground"
                        onClick={() => rotate(client.id)}
                        disabled={busyId !== null}
                        aria-label={`Rotate ${client.name}`}
                      >
                        {busyId === client.id ? (
                          <RefreshCw className="animate-spin" />
                        ) : (
                          <Fingerprint />
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => revoke(client.id)}
                        disabled={busyId !== null}
                        aria-label={`Revoke ${client.name}`}
                      >
                        <Trash2 />
                      </Button>
                    </>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create API client</DialogTitle>
            <DialogDescription>
              The secret is shown once. Store it in the customer&apos;s secret manager.
            </DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={submit}>
            <div className="space-y-2">
              <Label htmlFor="client-name">Name</Label>
              <Input
                id="client-name"
                name="name"
                placeholder="Acme production"
                required
                autoComplete="off"
              />
            </div>
            <div className="space-y-2">
              <Label>Assign to Supabase user</Label>
              {selectedUser ? (
                <div className="flex items-center justify-between gap-3 rounded-md border bg-muted/30 px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{selectedUser.email}</p>
                    {selectedUser.name ? (
                      <p className="truncate text-xs text-muted-foreground">
                        {selectedUser.name}
                      </p>
                    ) : null}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSelectedUser(null);
                      setUserQuery("");
                    }}
                  >
                    Change
                  </Button>
                </div>
              ) : (
                <>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={userQuery}
                      onChange={(event) => setUserQuery(event.target.value)}
                      placeholder="Search by email or name"
                      autoComplete="off"
                      className="pl-9"
                    />
                  </div>
                  <div className="max-h-52 overflow-y-auto rounded-md border">
                    {userPending ? (
                      <div className="flex items-center gap-2 px-3 py-3 text-sm text-muted-foreground">
                        <Loader2 className=" animate-spin" />
                        Searching…
                      </div>
                    ) : userError ? (
                      <p className="px-3 py-3 text-sm text-destructive">{userError}</p>
                    ) : users.length === 0 ? (
                      <div className="px-3 py-3 text-sm leading-relaxed text-muted-foreground">
                        No users found.{" "}
                        <a
                          href={`https://supabase.com/dashboard/project/${detail.ref}/auth/users`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-foreground underline underline-offset-4"
                        >
                          Invite one in Supabase
                        </a>
                        .
                      </div>
                    ) : (
                      users.map((user) => (
                        <button
                          key={user.id}
                          type="button"
                          onClick={() => {
                            setSelectedUser(user);
                            setUserQuery("");
                          }}
                          className="flex w-full items-start gap-3 border-b px-3 py-2.5 text-left transition last:border-b-0 hover:bg-muted"
                        >
                          <UserRound className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">
                              {user.email}
                            </span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {user.name ?? "No display name"}
                            </span>
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </>
              )}
              <input type="hidden" name="subjectUserId" value={selectedUser?.id ?? ""} />
              <p className="text-xs text-muted-foreground">
                The client acts as this Supabase user. Existing RLS policies and code
                keep working.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="client-scopes">Scopes</Label>
              <Input
                id="client-scopes"
                name="scopes"
                placeholder="read:items, write:orders"
                autoComplete="off"
              />
              <p className="text-xs text-muted-foreground">
                Comma or space separated. These become the token&apos;s{" "}
                <span className="font-mono text-[11px]">scopes</span> claim.
              </p>
            </div>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              </DialogClose>
              <Button type="submit" disabled={pending}>
                {pending ? "Creating…" : "Create client"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
