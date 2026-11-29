import { Check, Copy, KeyRound, X } from "lucide-react";
import { useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "./ui/alert";
import { Button } from "./ui/button";

export function OneTimeSecret({
  label,
  value,
  onDismiss,
}: {
  label: string;
  value: string;
  onDismiss?: () => void;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Alert className="border-success/20 bg-success-soft text-success-foreground">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <AlertTitle className="flex items-center gap-2 text-success-foreground">
            <KeyRound className="size-4" />
            {label}
          </AlertTitle>
          <AlertDescription className="mt-3 space-y-2">
            <code className="block break-all rounded-lg border border-success/20 bg-card/70 px-3 py-2 font-mono text-xs text-success-foreground">
              {value}
            </code>
            <p className="text-xs text-success-foreground">Shown once. Store it now.</p>
          </AlertDescription>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={copy}
            className="border-success/30 bg-card/60 hover:bg-card"
          >
            {copied ? <Check /> : <Copy />}
            {copied ? "Copied" : "Copy"}
          </Button>
          {onDismiss ? (
            <Button variant="ghost" size="icon" onClick={onDismiss} aria-label="Dismiss">
              <X />
            </Button>
          ) : null}
        </div>
      </div>
    </Alert>
  );
}
