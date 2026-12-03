import { HeadContent, Outlet, Scripts, createRootRoute, redirect } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getRequestHostname, getSession } from "../server/auth";
import appCss from "../styles.css?url";

const PUBLIC_PATHS = new Set([
  "/login",
  "/permissions",
  "/auth/connect/callback",
  "/auth/callback",
]);

function isPublicPath(pathname: string): boolean {
  return (
    PUBLIC_PATHS.has(pathname) ||
    pathname.startsWith("/api/") ||
    pathname === "/docs" ||
    pathname.startsWith("/docs/")
  );
}

export const Route = createRootRoute({
  beforeLoad: async ({ location }) => {
    const host =
      typeof window !== "undefined" ? window.location.host : await getRequestHostname();
    const docsHost = host === "patiom.dev" || host === "www.patiom.dev";

    if (docsHost) {
      if (location.pathname === "/") {
        throw redirect({ href: "/docs" });
      }
      const allowed =
        location.pathname === "/docs" ||
        location.pathname.startsWith("/docs/") ||
        location.pathname.startsWith("/assets/") ||
        location.pathname === "/favicon.svg";
      if (!allowed) {
        const suffix = location.href.replace(/^https?:\/\/[^/]+/, "");
        throw redirect({
          href: `https://app.patiom.dev${suffix.startsWith("/") ? suffix : `/${suffix}`}`,
        });
      }
    }

    if (isPublicPath(location.pathname)) return { session: null };
    const session = await getSession();
    if (!session) throw redirect({ to: "/login", search: { error: undefined } });
    return { session };
  },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Patiom" },
      { name: "theme-color", content: "#f4f4f2" },
      {
        name: "description",
        content: "Machine-to-machine auth for Supabase apps, without a proxy.",
      },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
    ],
  }),
  shellComponent: RootDocument,
  component: RootComponent,
  errorComponent: RootError,
});

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  return (
    <TooltipProvider delayDuration={200}>
      <Outlet />
    </TooltipProvider>
  );
}

function RootError({ error, reset }: { error: unknown; reset: () => void }) {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-lg rounded-xl border bg-surface p-8 shadow-[0_32px_80px_-56px_rgba(34,34,33,0.45)]">
        <p className="eyebrow">Something went wrong</p>
        <h1 className="mt-3 text-2xl font-medium tracking-[-0.03em]">
          Patiom could not load this page
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {message ||
            "Check that the Supabase OAuth app has projects:read, database:write, and auth:write."}
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-9 items-center justify-center rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            Try again
          </button>
          <a
            href="/login"
            className="inline-flex h-9 items-center justify-center rounded-full border border-input bg-card px-4 text-sm font-medium"
          >
            Back to sign in
          </a>
        </div>
      </div>
    </div>
  );
}
