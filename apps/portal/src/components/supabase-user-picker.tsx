"use client";

import {
  Check,
  ChevronDown,
  ExternalLink,
  Loader2,
  Search,
  UserRound,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "./ui/badge";
import { Input } from "./ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { cn } from "@/lib/utils";
import { searchProjectUsers } from "@/server/clients";
import type { SupabaseAuthUser } from "@/server/types";

function providerLabel(provider: string): string {
  switch (provider) {
    case "email":
      return "Email";
    case "github":
      return "GitHub";
    case "google":
      return "Google";
    case "gitlab":
      return "GitLab";
    case "azure":
      return "Azure";
    case "apple":
      return "Apple";
    default:
      return provider.charAt(0).toUpperCase() + provider.slice(1);
  }
}

function formatCreated(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function SupabaseUserPicker({
  projectRef,
  value,
  onChange,
  disabled,
}: {
  projectRef: string;
  value: SupabaseAuthUser | null;
  onChange: (user: SupabaseAuthUser | null) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<SupabaseAuthUser[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setPending(true);
      setError(null);
      try {
        const results = await searchProjectUsers({
          data: { ref: projectRef, query },
        });
        if (!cancelled) setUsers(results);
      } catch (cause) {
        if (!cancelled) {
          setUsers([]);
          setError(
            cause instanceof Error ? cause.message : "Could not load Supabase users.",
          );
        }
      } finally {
        if (!cancelled) setPending(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, query, projectRef]);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) setQuery("");
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            "flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
            open && "border-ring ring-[3px] ring-ring/50",
          )}
        >
          <span className="flex min-w-0 items-center gap-2">
            <UserRound className="size-4 shrink-0 text-muted-foreground" />
            {value ? (
              <span className="min-w-0 text-left">
                <span className="block truncate text-sm font-medium">{value.email}</span>
                {value.name ? (
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {value.name}
                  </span>
                ) : null}
              </span>
            ) : (
              <span className="text-sm text-muted-foreground">
                Select a Supabase user
              </span>
            )}
          </span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        portal={false}
        className="w-[var(--radix-popover-trigger-width)] p-0"
        align="start"
      >
        <div className="border-b p-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by email or name"
              autoComplete="off"
              autoFocus
              className="h-8 pl-8"
            />
          </div>
        </div>
        <div className="max-h-64 overflow-y-auto p-1">
          {pending ? (
            <div className="flex items-center gap-2 px-2.5 py-3 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Searching…
            </div>
          ) : error ? (
            <p className="px-2.5 py-3 text-sm text-destructive">{error}</p>
          ) : users.length === 0 ? (
            <div className="px-2.5 py-3 text-sm leading-relaxed text-muted-foreground">
              No users found.{" "}
              <a
                href={`https://supabase.com/dashboard/project/${projectRef}/auth/users`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4"
              >
                Invite one in Supabase
                <ExternalLink className="size-3" />
              </a>
              .
            </div>
          ) : (
            users.map((user) => (
              <button
                key={user.id}
                type="button"
                onClick={() => {
                  onChange(user);
                  setOpen(false);
                  setQuery("");
                }}
                className={cn(
                  "flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition hover:bg-muted",
                  value?.id === user.id && "bg-signal-soft/60",
                )}
              >
                <UserRound className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{user.email}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-[11px] text-muted-foreground">
                      {user.name ?? "No display name"}
                    </span>
                    {user.providers.map((provider) => (
                      <Badge
                        key={provider}
                        variant="outline"
                        className="px-1.5 py-0 text-[9px] font-normal"
                      >
                        {providerLabel(provider)}
                      </Badge>
                    ))}
                    {!user.emailConfirmedAt ? (
                      <Badge
                        variant="warning"
                        className="px-1.5 py-0 text-[9px] font-normal"
                      >
                        Unconfirmed
                      </Badge>
                    ) : null}
                  </span>
                  <span className="mt-0.5 block text-[10px] text-muted-foreground">
                    Created {formatCreated(user.createdAt)}
                  </span>
                </span>
                {value?.id === user.id ? (
                  <Check className="mt-0.5 size-4 shrink-0 text-signal" />
                ) : null}
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
