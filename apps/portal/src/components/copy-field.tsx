import { CopyButton } from "./copy-button";
import { cn } from "../lib/utils";

export function CopyField({
  label,
  value,
  hint,
  mono = true,
  className,
}: {
  label: string;
  value: string;
  hint?: string;
  mono?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start gap-3 border-b border-border/70 py-3 last:border-b-0", className)}>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
          {label}
        </p>
        <p
          className={cn(
            "mt-1 break-all text-sm",
            mono && "font-mono text-[12px] leading-relaxed",
          )}
        >
          {value || "—"}
        </p>
        {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      <CopyButton value={value} size="icon" variant="ghost" label={`Copy ${label}`} />
    </div>
  );
}
