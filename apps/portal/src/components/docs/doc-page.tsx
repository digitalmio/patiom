import type { ReactNode } from "react";

export function DocPage({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <article className="max-w-3xl">
      <header>
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="mt-3 text-3xl font-medium leading-[1.08] tracking-[-0.035em] text-foreground sm:text-4xl">
          {title}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{description}</p>
      </header>
      <div className="docs-prose mt-8">{children}</div>
    </article>
  );
}
