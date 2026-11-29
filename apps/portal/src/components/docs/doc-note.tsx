import { Info, ShieldCheck, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

const variants = {
  info: {
    icon: Info,
    className: "border-signal-ring bg-signal-soft/60",
    iconClassName: "text-signal",
    titleClassName: "text-success-foreground",
    bodyClassName: "text-success-foreground/80",
  },
  warning: {
    icon: TriangleAlert,
    className: "border-warning/30 bg-warning-soft/60",
    iconClassName: "text-warning-foreground",
    titleClassName: "text-warning-foreground",
    bodyClassName: "text-warning-foreground/80",
  },
  danger: {
    icon: TriangleAlert,
    className: "border-destructive/20 bg-destructive/5",
    iconClassName: "text-destructive",
    titleClassName: "text-destructive",
    bodyClassName: "text-destructive/80",
  },
  success: {
    icon: ShieldCheck,
    className: "border-success/20 bg-success-soft/60",
    iconClassName: "text-success",
    titleClassName: "text-success-foreground",
    bodyClassName: "text-success-foreground/80",
  },
};

export function DocNote({
  title,
  variant = "info",
  children,
}: {
  title?: string;
  variant?: keyof typeof variants;
  children: ReactNode;
}) {
  const config = variants[variant];
  const Icon = config.icon;

  return (
    <div className={cn("my-5 flex gap-3 rounded-lg border px-4 py-3", config.className)}>
      <Icon className={cn("mt-0.5 size-4 shrink-0", config.iconClassName)} />
      <div className={cn("min-w-0 text-xs leading-relaxed", config.bodyClassName)}>
        {title ? (
          <p className={cn("font-medium", config.titleClassName)}>{title}</p>
        ) : null}
        <div className={title ? "mt-1" : undefined}>{children}</div>
      </div>
    </div>
  );
}
