import { Link, Outlet, createFileRoute, useRouterState } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, BookOpen, ChevronDown, ExternalLink } from "lucide-react";
import type { ReactNode } from "react";
import { Logo } from "@/components/logo";
import {
  docHref,
  docIndex,
  docsGroups,
  docsItems,
  type DocItem,
} from "@/components/docs/docs-nav";

export const Route = createFileRoute("/docs")({
  component: DocsLayout,
});

function DocsLink({
  item,
  className,
  children,
  onClick,
}: {
  item: DocItem;
  className?: string;
  children: ReactNode;
  onClick?: () => void;
}) {
  return (
    <a href={docHref(item.slug)} className={className} onClick={onClick}>
      {children}
    </a>
  );
}

function DocsNav({ pathname }: { pathname: string }) {
  return (
    <nav className="space-y-6">
      {docsGroups.map((group) => (
        <div key={group.label}>
          <p className="font-mono text-[9px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
            {group.label}
          </p>
          <ul className="mt-2 space-y-0.5">
            {group.items.map((item) => {
              const active = pathname === docHref(item.slug);
              return (
                <li key={item.slug || "index"}>
                  <DocsLink
                    item={item}
                    className={
                      active
                        ? "block rounded-md bg-signal-soft px-3 py-2 text-sm font-medium text-success-foreground"
                        : "block rounded-md px-3 py-2 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground"
                    }
                  >
                    {item.title}
                  </DocsLink>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function MobileNav({ pathname }: { pathname: string }) {
  const active = docsItems.find((item) => pathname === docHref(item.slug));
  return (
    <details className="group mb-8 rounded-lg border bg-surface lg:hidden">
      <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium">
        <span className="flex items-center gap-2">
          <BookOpen className="size-4 text-muted-foreground" />
          {active?.title ?? "Documentation"}
        </span>
        <ChevronDown className="size-4 text-muted-foreground transition group-open:rotate-180" />
      </summary>
      <div className="border-t px-3 py-3">
        <DocsNav pathname={pathname} />
      </div>
    </details>
  );
}

function DocsFooter({ pathname }: { pathname: string }) {
  const slug = pathname === "/docs" ? "" : pathname.replace(/^\/docs\//, "");
  const index = docIndex(slug);
  if (index < 0) return null;
  const previous = index > 0 ? docsItems[index - 1] : undefined;
  const next = index < docsItems.length - 1 ? docsItems[index + 1] : undefined;

  return (
    <div className="mt-14 border-t pt-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch sm:justify-between">
        {previous ? (
          <DocsLink
            item={previous}
            className="group flex min-w-0 flex-1 flex-col rounded-lg border bg-surface px-4 py-3 transition hover:bg-muted"
          >
            <span className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
              <ArrowLeft className="size-3" />
              Previous
            </span>
            <span className="mt-1 truncate text-sm font-medium">{previous.title}</span>
          </DocsLink>
        ) : (
          <div className="hidden flex-1 sm:block" />
        )}
        {next ? (
          <DocsLink
            item={next}
            className="group flex min-w-0 flex-1 flex-col rounded-lg border bg-surface px-4 py-3 text-right transition hover:bg-muted"
          >
            <span className="flex items-center justify-end gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
              Next
              <ArrowRight className="size-3" />
            </span>
            <span className="mt-1 truncate text-sm font-medium">{next.title}</span>
          </DocsLink>
        ) : (
          <DocsLink
            item={{ slug: "", title: "Back to the top", description: "" }}
            className="group flex min-w-0 flex-1 flex-col rounded-lg border bg-surface px-4 py-3 text-right transition hover:bg-muted"
          >
            <span className="flex items-center justify-end gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
              Back
              <ArrowRight className="size-3" />
            </span>
            <span className="mt-1 truncate text-sm font-medium">Getting started</span>
          </DocsLink>
        )}
      </div>
    </div>
  );
}

function DocsLayout() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              to="/docs"
              aria-label="Patiom docs"
              className="flex shrink-0 items-center transition-opacity hover:opacity-70"
              onClick={() => {
                if (window.location.pathname === "/docs") {
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }
              }}
            >
              <Logo className="h-5 w-auto text-foreground" />
            </Link>
            <span className="hidden h-4 w-px bg-border sm:block" />
            <span className="hidden font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground sm:block">
              Docs
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <a
              href="https://app.patiom.dev/permissions"
              className="hidden rounded-full px-3 py-2 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground sm:block"
            >
              Permissions
            </a>
            <a
              href="https://app.patiom.dev"
              className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3.5 py-2 text-sm font-medium transition hover:bg-muted"
            >
              Console
              <ExternalLink className="size-3.5" />
            </a>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-6xl gap-10 px-5 py-8 sm:px-8 lg:py-12">
        <aside className="hidden w-56 shrink-0 lg:block">
          <div className="sticky top-24">
            <DocsNav pathname={pathname} />
            <div className="mt-8 border-t pt-4">
              <a
                href="https://app.patiom.dev/permissions"
                className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
              >
                Why these permissions?
              </a>
            </div>
          </div>
        </aside>

        <main className="min-w-0 flex-1">
          <MobileNav pathname={pathname} />
          <Outlet />
          <DocsFooter pathname={pathname} />
        </main>
      </div>
    </div>
  );
}
