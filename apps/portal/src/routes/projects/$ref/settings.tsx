import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Check, Globe, KeyRound, Loader2, Settings } from "lucide-react";
import { useState } from "react";
import { useProject } from "@/components/project-context";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateProjectTtl } from "@/server/settings";

export const Route = createFileRoute("/projects/$ref/settings")({
  component: SettingsPage,
});

const presets = [300, 900, 1800, 3600];

function formatTtl(seconds: number): string {
  if (seconds % 60 === 0) {
    const minutes = seconds / 60;
    return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  }
  return `${seconds} seconds`;
}

function SettingsPage() {
  const detail = useProject();
  const router = useRouter();
  const [ttl, setTtl] = useState(detail.accessTokenTtlSeconds);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const dirty = ttl !== detail.accessTokenTtlSeconds;

  async function save() {
    setPending(true);
    setError(null);
    setSaved(false);
    try {
      await updateProjectTtl({
        data: { ref: detail.ref, accessTokenTtlSeconds: ttl },
      });
      setSaved(true);
      await router.invalidate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the setting.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <p className="eyebrow">Settings</p>
        <h2 className="mt-2 text-2xl font-medium tracking-[-0.03em]">Project settings</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          Security and runtime settings for {detail.name}. Changes affect new tokens, not
          tokens that are already issued.
        </p>
      </div>

      <Card>
        <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="size-4 text-muted-foreground" />
              M2M access token lifetime
            </CardTitle>
            <CardDescription className="mt-1">
              How long a client_credentials token stays valid before the client must
              exchange its key and secret again.
            </CardDescription>
          </div>
          <Badge variant="outline">{formatTtl(detail.accessTokenTtlSeconds)}</Badge>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-wrap gap-2">
            {presets.map((preset) => (
              <Button
                key={preset}
                type="button"
                variant={ttl === preset ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  setTtl(preset);
                  setSaved(false);
                }}
              >
                {formatTtl(preset)}
              </Button>
            ))}
          </div>

          <div className="max-w-xs space-y-2">
            <Label htmlFor="ttl">Custom lifetime (seconds)</Label>
            <Input
              id="ttl"
              type="number"
              min={60}
              max={3600}
              step={1}
              value={ttl}
              onChange={(event) => {
                setTtl(Number(event.target.value));
                setSaved(false);
              }}
            />
            <p className="text-xs text-muted-foreground">
              Between 60 and 3600 seconds. The default is 900 seconds (15 minutes).
            </p>
          </div>

          <Alert className="border-warning/20 bg-warning-soft/60">
            <AlertDescription className="text-warning-foreground">
              JWTs cannot be revoked before they expire. A longer lifetime increases the
              window in which a stolen token remains valid. Shortening it is always safe.
            </AlertDescription>
          </Alert>

          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          {saved ? (
            <p className="flex items-center gap-1.5 text-sm text-success-foreground">
              <Check className="size-4" />
              Saved. New tokens will use {formatTtl(ttl)}.
            </p>
          ) : null}

          <div className="flex items-center gap-3">
            <Button onClick={save} disabled={pending || !dirty}>
              {pending ? <Loader2 className="animate-spin" /> : <Settings />}
              {pending ? "Saving…" : "Save changes"}
            </Button>
            {dirty ? (
              <span className="text-xs text-muted-foreground">Unsaved changes</span>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Globe className="size-4 text-muted-foreground" />
            Custom domains
          </CardTitle>
          <CardDescription>
            Serve the issuer on a domain you control, such as auth.acme.com.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between gap-4 rounded-lg border border-dashed bg-muted/40 px-4 py-3">
            <p className="text-xs leading-relaxed text-muted-foreground">
              Coming soon. The default issuer is{" "}
              <span className="font-mono text-[11px] text-foreground">{detail.issuer}</span>.
            </p>
            <Badge variant="outline">planned</Badge>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
