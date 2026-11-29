import { ChevronDown, Loader2, LogOut } from "lucide-react";
import { useState } from "react";
import type { SessionUser } from "../server/types";
import { cn } from "../lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";

function initials(session: SessionUser) {
  const source = session.username || session.email?.split("@")[0] || "P";
  const parts = source.trim().split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 0) return "P";
  if (parts.length === 1) return (parts[0] ?? "P").slice(0, 2).toUpperCase();
  return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
}

export function AccountMenu({
  session,
  variant = "pill",
  side,
  className,
}: {
  session: SessionUser;
  variant?: "pill" | "sidebar";
  side?: "top" | "bottom" | "left" | "right";
  className?: string;
}) {
  const [pending, setPending] = useState(false);

  async function handleSignOut() {
    setPending(true);
    try {
      await fetch("/api/auth/signout", { method: "POST", credentials: "same-origin" });
      window.location.assign("/login");
    } finally {
      setPending(false);
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            "flex items-center gap-2 rounded-full border bg-card px-1.5 py-1 text-left transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30",
            variant === "sidebar" && "w-full rounded-lg border-transparent bg-transparent px-2 py-2",
            className,
          )}
        >
          <span className="grid size-7 shrink-0 place-items-center rounded-full border border-signal-ring bg-signal-soft text-[10px] font-medium text-signal">
            {initials(session)}
          </span>
          <span className="hidden min-w-0 flex-1 sm:block">
            <span className="block truncate text-xs font-medium leading-tight">
              {session.username || session.email || "Supabase account"}
            </span>
            <span className="block truncate text-[10px] text-muted-foreground">
              {session.email ?? (session.username ? "Organization" : "Supabase OAuth")}
            </span>
          </span>
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side={side} className="w-64">
        <DropdownMenuLabel className="font-normal">
          <p className="text-sm font-medium">
            {session.username || session.email || "Supabase account"}
          </p>
          <p className="truncate text-[11px] text-muted-foreground">
            {session.email ?? "Supabase organization"}
          </p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={(event) => {
            event.preventDefault();
            void handleSignOut();
          }}
          disabled={pending}
        >
          {pending ? <Loader2 className="animate-spin" /> : <LogOut />}
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
