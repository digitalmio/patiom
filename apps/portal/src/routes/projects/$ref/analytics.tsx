import { createFileRoute } from "@tanstack/react-router";
import { Activity, BarChart3, Fingerprint, Gauge } from "lucide-react";
import { useProject } from "@/components/project-context";
import { UsagePanel, formatRelative } from "@/components/usage-panel";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/projects/$ref/analytics")({
  head: () => ({
    meta: [{ title: "Analytics · Patiom" }],
  }),
  component: AnalyticsPage,
});

function AnalyticsPage() {
  const detail = useProject();
  const { stats } = detail;
  const totalClients = detail.clients.length;
  const active = detail.clientCount;
  const revoked = detail.revokedCount;
  const activeShare = totalClients > 0 ? Math.round((active / totalClients) * 100) : 0;

  const scopeCounts = new Map<string, number>();
  for (const client of detail.clients) {
    if (client.revokedAt) continue;
    for (const scope of client.scopes) {
      scopeCounts.set(scope, (scopeCounts.get(scope) ?? 0) + 1);
    }
  }
  const scopes = [...scopeCounts.entries()].sort((a, b) => b[1] - a[1]);
  const maxTop = Math.max(1, ...stats.topClients.map((client) => client.count));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Analytics</p>
          <h2 className="mt-2 text-2xl font-medium tracking-[-0.03em]">
            {stats.total.toLocaleString()}{" "}
            <span className="text-base font-normal text-muted-foreground">
              tokens issued in 30 days
            </span>
          </h2>
        </div>
        <div className="flex gap-6">
          <div>
            <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
              Active clients
            </p>
            <p className="mt-1 text-lg font-medium">{stats.activeClients}</p>
          </div>
          <div>
            <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
              Last token
            </p>
            <p className="mt-1 text-lg font-medium">{formatRelative(stats.lastIssuedAt)}</p>
          </div>
        </div>
      </div>

      <UsagePanel
        stats={stats}
        clientCount={active}
        revokedCount={revoked}
        scopeCount={scopes.length}
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-xl border border-white/10 bg-night p-5 text-white">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/45">
                Clients
              </p>
              <p className="mt-2 text-2xl font-medium">
                {totalClients} <span className="text-sm font-normal text-white/50">total</span>
              </p>
            </div>
            <Fingerprint className="size-4 text-white/30" />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-4">
            <div>
              <p className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-white/40">
                <span className="size-1.5 rounded-full bg-signal" />
                Active
              </p>
              <p className="mt-1 text-xl font-medium">{active}</p>
            </div>
            <div>
              <p className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-white/40">
                <span className="size-1.5 rounded-full bg-white/25" />
                Revoked
              </p>
              <p className="mt-1 text-xl font-medium">{revoked}</p>
            </div>
          </div>
          <div className="mt-4">
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-signal" style={{ width: `${activeShare}%` }} />
            </div>
            <p className="mt-2 font-mono text-[9px] uppercase tracking-[0.14em] text-white/35">
              {activeShare}% active
            </p>
          </div>
        </section>

        <section className="rounded-xl border border-white/10 bg-night p-5 text-white">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/45">
                Top clients
              </p>
              <p className="mt-2 text-2xl font-medium">
                {stats.topClients.length}{" "}
                <span className="text-sm font-normal text-white/50">with usage</span>
              </p>
            </div>
            <Activity className="size-4 text-white/30" />
          </div>
          {stats.topClients.length === 0 ? (
            <p className="mt-5 text-xs text-white/40">No token usage in this period.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {stats.topClients.map((client) => (
                <li key={client.clientId}>
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="truncate text-xs font-medium">
                      {client.name ?? client.clientId}
                    </p>
                    <p className="shrink-0 font-mono text-[10px] text-white/50">
                      {client.count.toLocaleString()}
                    </p>
                  </div>
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-signal/80"
                      style={{ width: `${Math.max(4, Math.round((client.count / maxTop) * 100))}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <Card>
        <CardHeader className="flex-row items-start justify-between gap-4 space-y-0 border-b px-5 py-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Gauge className="size-4 text-muted-foreground" />
              Scopes in use
            </CardTitle>
            <CardDescription className="mt-1">
              Scopes are claims. Your RLS policies decide what they mean.
            </CardDescription>
          </div>
          <BarChart3 className="size-4 text-muted-foreground" />
        </CardHeader>
        <CardContent className="pt-0">
          {scopes.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">No scopes on active clients yet.</p>
          ) : (
            <ul>
              {scopes.map(([scope, count]) => (
                <li
                  key={scope}
                  className="flex items-center gap-3 border-b border-border/70 py-3 last:border-b-0"
                >
                  <code className="min-w-0 flex-1 truncate font-mono text-[11px]">{scope}</code>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {count} client{count === 1 ? "" : "s"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
