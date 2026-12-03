import type { TokenStats } from "@/server/types";
import { cn } from "@/lib/utils";

function pointsForDays(daily: TokenStats["daily"], days: number) {
  const counts = new Map(daily.map((point) => [point.date, point.count]));
  const points: Array<{ date: string; count: number }> = [];
  const now = new Date();
  for (let index = days - 1; index >= 0; index -= 1) {
    const date = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - index),
    );
    const key = date.toISOString().slice(0, 10);
    points.push({ date: key, count: counts.get(key) ?? 0 });
  }
  return points;
}

export function formatRelative(value: string | null): string {
  if (!value) return "never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "never";
  const seconds = Math.round((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

function AxisDate({ value }: { value: string }) {
  const date = new Date(`${value}T00:00:00Z`);
  return (
    <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-white/35">
      {date.toLocaleDateString(undefined, { month: "short", day: "numeric" })}
    </span>
  );
}

export function UsagePanel({
  stats,
  clientCount,
  revokedCount,
  scopeCount,
  className,
}: {
  stats: TokenStats;
  clientCount: number;
  revokedCount: number;
  scopeCount: number;
  className?: string;
}) {
  const points = pointsForDays(stats.daily, 30);
  const max = Math.max(1, ...points.map((point) => point.count));
  const topClient = stats.topClients[0];

  return (
    <section
      className={cn(
        "overflow-hidden rounded-xl border border-white/10 bg-night p-5 text-white sm:p-6",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/45">
            Token endpoint
          </p>
          <p className="mt-2 text-3xl font-medium tracking-[-0.03em]">
            {stats.total.toLocaleString()}{" "}
            <span className="text-base font-normal text-white/50">issued · 30d</span>
          </p>
          <p className="mt-1 text-xs text-white/45">
            {stats.activeClients} active client
            {stats.activeClients === 1 ? "" : "s"} in the period
          </p>
        </div>
        <div className="flex gap-6 sm:gap-8">
          <div>
            <p className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-white/40">
              <span className="size-1.5 rounded-full bg-signal" />
              Active
            </p>
            <p className="mt-1 text-xl font-medium">{stats.activeClients}</p>
          </div>
          <div>
            <p className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-white/40">
              <span className="size-1.5 rounded-full bg-white/25" />
              Last token
            </p>
            <p className="mt-1 text-sm font-medium">{formatRelative(stats.lastIssuedAt)}</p>
          </div>
        </div>
      </div>

      <div className="mt-6 flex h-28 items-end gap-[3px]" role="img" aria-label="Tokens issued over the last 30 days">
        {points.map((point) => (
          <div
            key={point.date}
            className="group relative flex h-full flex-1 items-end"
            title={`${point.date}: ${point.count} token${point.count === 1 ? "" : "s"}`}
          >
            <div
              className="w-full rounded-sm bg-signal/80 transition-colors group-hover:bg-signal"
              style={{
                height:
                  point.count === 0
                    ? "3px"
                    : `${Math.max(7, Math.round((point.count / max) * 100))}%`,
              }}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between">
        <AxisDate value={points[0]?.date ?? ""} />
        <AxisDate value={points[points.length - 1]?.date ?? ""} />
      </div>

      <div className="mt-5 grid gap-4 border-t border-white/10 pt-4 sm:grid-cols-2 lg:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1.8fr)]">
        <div>
          <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-white/40">Clients</p>
          <p className="mt-1 text-lg font-medium">{clientCount}</p>
        </div>
        <div>
          <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-white/40">Revoked</p>
          <p className="mt-1 text-lg font-medium">{revokedCount}</p>
        </div>
        <div>
          <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-white/40">Scopes</p>
          <p className="mt-1 text-lg font-medium">{scopeCount}</p>
        </div>
        <div className="min-w-0">
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-white/40">
              Top client
            </p>
            {topClient ? (
              <span className="shrink-0 font-mono text-[9px] text-white/35">
                {topClient.count.toLocaleString()} token
                {topClient.count === 1 ? "" : "s"}
              </span>
            ) : null}
          </div>
          <p
            className="mt-1 truncate text-sm font-medium"
            title={topClient?.name ?? undefined}
          >
            {topClient?.name ?? "—"}
          </p>
        </div>
      </div>
    </section>
  );
}
