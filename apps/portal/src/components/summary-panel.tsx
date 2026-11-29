import type { ReactNode } from "react";
import { cn } from "../lib/utils";
import { DnaPattern } from "./dna-pattern";

export function SummaryPanel({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("relative overflow-hidden rounded-lg border bg-tile", className)}>
      <DnaPattern className="opacity-[0.1] [mask-image:radial-gradient(ellipse_at_center,black_18%,transparent_78%)]" />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
