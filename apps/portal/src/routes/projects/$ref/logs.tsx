import { createFileRoute } from "@tanstack/react-router";
import { Loader2, ScrollText } from "lucide-react";
import { useState } from "react";
import { formatRelative } from "@/components/usage-panel";
import { useProject } from "@/components/project-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getAuditEvents } from "@/server/logs";
import type { AuditEvent } from "@/server/types";

export const Route = createFileRoute("/projects/$ref/logs")({
  loader: async ({ params }) => ({
    events: await getAuditEvents({ data: { ref: params.ref, limit: 50 } }),
  }),
  component: LogsPage,
});

const filters = [
  { value: "", label: "All" },
  { value: "token_issued", label: "Tokens" },
  { value: "client_created", label: "Created" },
  { value: "client_rotated", label: "Rotated" },
  { value: "client_revoked", label: "Revoked" },
];

const labels: Record<string, string> = {
  token_issued: "Token issued",
  client_created: "Client created",
  client_rotated: "Client rotated",
  client_revoked: "Client revoked",
};

function badgeVariant(event: string): "success" | "outline" | "warning" | "destructive" {
  if (event === "token_issued") return "success";
  if (event === "client_rotated") return "warning";
  if (event === "client_revoked") return "destructive";
  return "outline";
}

function detailText(event: AuditEvent): string {
  if (event.detail?.scopes?.length) return event.detail.scopes.join(" ");
  if (event.detail?.name) return event.detail.name;
  return "—";
}

function LogsPage() {
  const detail = useProject();
  const { events: initial } = Route.useLoaderData();
  const [events, setEvents] = useState<AuditEvent[]>(initial);
  const [filter, setFilter] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(nextFilter: string) {
    setPending(true);
    setError(null);
    try {
      const rows = await getAuditEvents({
        data: { ref: detail.ref, limit: 50, event: nextFilter || null },
      });
      setEvents(rows);
      setFilter(nextFilter);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load logs.");
    } finally {
      setPending(false);
    }
  }

  async function loadMore() {
    const before = events[events.length - 1]?.createdAt;
    if (!before) return;
    setPending(true);
    setError(null);
    try {
      const rows = await getAuditEvents({
        data: { ref: detail.ref, limit: 50, event: filter || null, before },
      });
      setEvents((current) => [...current, ...rows]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load more logs.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Logs</p>
          <h2 className="mt-2 text-2xl font-medium tracking-[-0.03em]">Activity</h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Client lifecycle and token issuance from this project&apos;s audit table.
            No secrets or token values are stored here.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {filters.map((item) => (
            <Button
              key={item.value}
              size="sm"
              variant={filter === item.value ? "default" : "outline"}
              onClick={() => load(item.value)}
              disabled={pending}
            >
              {item.label}
            </Button>
          ))}
        </div>
      </div>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      {events.length === 0 ? (
        <div className="flex flex-col items-center gap-3 border-y border-border/70 py-14 text-center">
          <ScrollText className="size-5 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">No events yet.</p>
        </div>
      ) : (
        <ul className="border-t border-border/70">
          {events.map((event) => (
            <li
              key={event.id}
              className="flex flex-col gap-2 border-b border-border/70 px-3 py-3 sm:flex-row sm:items-center sm:gap-5 sm:px-4"
            >
              <div className="w-28 shrink-0">
                <p className="text-xs font-medium">{labels[event.event] ?? event.event}</p>
                <p className="mt-0.5 text-[10px] text-muted-foreground" title={event.createdAt}>
                  {formatRelative(event.createdAt)}
                </p>
              </div>
              <Badge variant={badgeVariant(event.event)} className="w-fit">
                {event.event.replaceAll("_", " ")}
              </Badge>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">
                  {event.clientName ?? event.clientId ?? "—"}
                </p>
                <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                  {event.clientId ?? ""}
                </p>
              </div>
              <p className="max-w-[18rem] truncate font-mono text-[10px] text-muted-foreground">
                {detailText(event)}
              </p>
            </li>
          ))}
        </ul>
      )}

      {events.length >= 50 ? (
        <div className="flex justify-center">
          <Button variant="outline" size="sm" onClick={loadMore} disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            {pending ? "Loading…" : "Load more"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
