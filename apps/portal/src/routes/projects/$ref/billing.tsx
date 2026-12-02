import { createFileRoute } from "@tanstack/react-router";
import { CreditCard, Sparkles } from "lucide-react";
import { useProject } from "@/components/project-context";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/projects/$ref/billing")({
  component: BillingPage,
});

function BillingPage() {
  const detail = useProject();
  const active = detail.clients.filter((client) => !client.revokedAt).length;

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
          <div>
            <CardTitle>Design partner</CardTitle>
            <CardDescription className="mt-1">
              Free while Patiom is validating with the first three teams.
            </CardDescription>
          </div>
          <Badge variant="success">free</Badge>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg border bg-surface p-4">
              <p className="text-xs font-medium text-muted-foreground">Plan</p>
              <p className="mt-2 text-lg font-medium">Design partner</p>
              <p className="mt-1 text-xs text-muted-foreground">No card required</p>
            </div>
            <div className="rounded-lg border bg-surface p-4">
              <p className="text-xs font-medium text-muted-foreground">Active clients</p>
              <p className="mt-2 text-lg font-medium">{active}</p>
              <p className="mt-1 text-xs text-muted-foreground">Unlimited during the POC</p>
            </div>
            <div className="rounded-lg border bg-surface p-4">
              <p className="text-xs font-medium text-muted-foreground">Token TTL</p>
              <p className="mt-2 text-lg font-medium">15 min default</p>
              <p className="mt-1 text-xs text-muted-foreground">ES256, rotated on request</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-signal" />
            Billing is coming later
          </CardTitle>
          <CardDescription>
            Patiom will add usage-based billing after the first three design partners.
            Nothing is metered or charged today.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-start gap-3 rounded-lg border border-dashed bg-muted/40 px-4 py-3">
            <CreditCard className="mt-0.5 size-4 text-muted-foreground" />
            <p className="text-xs leading-relaxed text-muted-foreground">
              Expected shape: a flat base fee per project, then a small per-active-client
              component. Token issuance stays unmetered so machine traffic never fails on
              billing.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
