import { cn } from "../lib/utils";

export function SupabaseMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      role="img"
      aria-label="Supabase"
      className={cn("size-4", className)}
    >
      <path
        d="M13.1 21.7c-.7.9-2.1.3-2.1-.8v-6.7h7.2c1.2 0 1.9 1.4 1.1 2.3l-6.2 5.2Z"
        fill="#3ECF8E"
      />
      <path
        d="M10.9 2.3c.7-.9 2.1-.3 2.1.8v6.7H5.8c-1.2 0-1.9-1.4-1.1-2.3l6.2-5.2Z"
        fill="#3ECF8E"
      />
    </svg>
  );
}
