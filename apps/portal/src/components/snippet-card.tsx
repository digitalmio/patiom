import type { ReactNode } from "react";
import { CopyButton } from "./copy-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";

export function SnippetCard({
  title,
  description,
  code,
  children,
}: {
  title: string;
  description: string;
  code: string;
  children?: ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-4 space-y-0 border-b px-5 py-4">
        <div>
          <CardTitle>{title}</CardTitle>
          <CardDescription className="mt-1">{description}</CardDescription>
        </div>
        <CopyButton value={code} />
      </CardHeader>
      <CardContent className="pt-4">
        <pre className="overflow-x-auto rounded-md bg-night p-4 font-mono text-[11px] leading-relaxed text-white">
          {code}
        </pre>
        {children}
      </CardContent>
    </Card>
  );
}
