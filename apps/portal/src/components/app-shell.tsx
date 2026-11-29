import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { SessionUser } from "../server/types";
import { AccountMenu } from "./account-menu";
import { Logo } from "./logo";

export function AppShell({
  session,
  children,
}: {
  session: SessionUser;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <Link
            to="/"
            aria-label="Patiom home"
            className="flex shrink-0 items-center transition-opacity hover:opacity-70"
            onClick={() => {
              if (window.location.pathname === "/") {
                window.scrollTo({ top: 0, behavior: "smooth" });
              }
            }}
          >
            <Logo className="h-6 w-auto text-foreground" />
          </Link>
          <div className="flex items-center gap-1.5">
            <a
              href="/docs"
              className="hidden rounded-full px-3 py-2 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground sm:block"
            >
              Docs
            </a>
            <AccountMenu session={session} />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8 lg:py-10">{children}</main>
    </div>
  );
}
