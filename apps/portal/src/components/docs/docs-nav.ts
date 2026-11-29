export interface DocItem {
  slug: string;
  title: string;
  description: string;
}

export interface DocGroup {
  label: string;
  items: DocItem[];
}

export const docsGroups: DocGroup[] = [
  {
    label: "Start",
    items: [
      {
        slug: "",
        title: "Getting started",
        description: "How Patiom works and the five-minute path to your first token.",
      },
      {
        slug: "connect",
        title: "Connect Supabase",
        description: "What onboarding changes in your project, and how to do it manually.",
      },
    ],
  },
  {
    label: "Use",
    items: [
      {
        slug: "clients",
        title: "API clients",
        description: "Create, rotate, and revoke machine credentials.",
      },
      {
        slug: "tokens",
        title: "Token endpoint",
        description: "Exchange a client key for a short-lived Supabase JWT.",
      },
      {
        slug: "supabase",
        title: "Supabase and RLS",
        description: "Send the token to PostgREST and write policies that use its claims.",
      },
    ],
  },
  {
    label: "Reference",
    items: [
      {
        slug: "api",
        title: "API reference",
        description: "Issuer, token, and admin API endpoints.",
      },
      {
        slug: "security",
        title: "Security and permissions",
        description: "Scopes, data ownership, and what Patiom never touches.",
      },
      {
        slug: "self-hosting",
        title: "Self-hosting",
        description: "Run the API and dashboard on your own Cloudflare account.",
      },
      {
        slug: "troubleshooting",
        title: "Troubleshooting",
        description: "The errors you will actually hit, and what causes them.",
      },
    ],
  },
];

export const docsItems = docsGroups.flatMap((group) => group.items);

export function docHref(slug: string): string {
  return slug ? `/docs/${slug}` : "/docs";
}

export function docBySlug(slug: string): DocItem | undefined {
  return docsItems.find((item) => item.slug === slug);
}

export function docIndex(slug: string): number {
  return docsItems.findIndex((item) => item.slug === slug);
}
