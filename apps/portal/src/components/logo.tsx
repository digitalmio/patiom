import type { HTMLAttributes } from "react";
import { cn } from "../lib/utils";

export function Logo({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      role="img"
      aria-label="Patiom"
      className={cn("inline-flex items-center gap-2 leading-none", className)}
      {...props}
    >
      <svg viewBox="0 0 24 24" className="h-full w-auto" aria-hidden="true">
        <path
          d="M5 2.6h8.1a6.2 6.2 0 0 1 0 12.4H9.2v6.4H5V2.6Z"
          fill="currentColor"
        />
        <circle cx="18.3" cy="18.4" r="3.1" fill="var(--signal)" />
      </svg>
      <span className="text-[1.12em] font-medium tracking-[-0.045em]">patiom</span>
    </span>
  );
}
