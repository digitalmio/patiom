const SCOPE_RE = /^[A-Za-z0-9:_-]{1,100}$/;

export function normalizeName(value: unknown): string {
  const name = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!name) throw new Error("Enter a client name.");
  if (name.length > 100) throw new Error("Client names are limited to 100 characters.");
  return name;
}

export function normalizeEmail(value: unknown): string | null {
  const email = String(value ?? "").trim();
  if (!email) return null;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Enter a valid customer email, or leave it empty.");
  }
  return email;
}

export function normalizeScopes(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : String(value ?? "").split(/[\s,]+/);
  const scopes = [
    ...new Set(
      raw
        .map((scope) => String(scope).trim())
        .filter(Boolean),
    ),
  ];
  if (scopes.length > 50) throw new Error("A client can have at most 50 scopes.");
  for (const scope of scopes) {
    if (!SCOPE_RE.test(scope)) {
      throw new Error(
        `Invalid scope "${scope}". Use letters, numbers, colons, underscores, or hyphens.`,
      );
    }
  }
  return scopes;
}
