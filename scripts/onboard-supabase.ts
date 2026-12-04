import { readFile } from "node:fs/promises";
import { config } from "dotenv";
import { JsonStore } from "../apps/api/src/json-store";

config({ path: ".env.local" });

const token = process.env.SUPABASE_ACCESS_TOKEN;
const ref = process.env.SUPABASE_REF;
const issuerUrl = process.env.ISSUER_URL;
const issuerBase = process.env.ISSUER_BASE ?? process.env.BASE_DOMAIN ?? "patiom.run";

if (!token) {
  console.error(
    "SUPABASE_ACCESS_TOKEN is required. Create a scoped personal access token with database:write and auth:write.",
  );
  process.exit(1);
}
if (!ref) {
  console.error("SUPABASE_REF is required");
  process.exit(1);
}
if (!issuerUrl) {
  console.error(
    "ISSUER_URL is required, e.g. https://rtmsptglfwpozzozqthg.patiom.run",
  );
  process.exit(1);
}

const api = "https://api.supabase.com/v1";
const headers = {
  authorization: `Bearer ${token}`,
  "content-type": "application/json",
};

async function call(path: string, init: RequestInit = {}, allow: number[] = [200, 201]) {
  const response = await fetch(`${api}${path}`, {
    ...init,
    headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
  });
  const text = await response.text();
  if (!allow.includes(response.status)) {
    throw new Error(`${init.method ?? "GET"} ${path} -> ${response.status}: ${text.slice(0, 500)}`);
  }
  return text ? (JSON.parse(text) as unknown) : null;
}

console.log(`Onboarding ${ref} with issuer ${issuerUrl}`);

const discovery = await fetch(`${issuerUrl.replace(/\/$/, "")}/.well-known/openid-configuration`);
if (!discovery.ok) {
  throw new Error(
    `Issuer discovery failed (${discovery.status}). Deploy the API and confirm ${issuerUrl} is reachable.`,
  );
}
console.log("✓ issuer discovery reachable");

const schemaFiles = [
  "packages/schema/sql/0003_patiom_schema.sql",
  "packages/schema/sql/0001_patiom.sql",
  "packages/schema/sql/0002_owner_ids.sql",
  "packages/schema/sql/0004_drop_zelko_aliases.sql",
  "packages/schema/sql/0005_client_usage.sql",
  "packages/schema/sql/0006_audit_events.sql",
];
const sql = (
  await Promise.all(schemaFiles.map((file) => readFile(file, "utf8")))
).join("\n\n");
await call(`/projects/${ref}/database/query`, {
  method: "POST",
  body: JSON.stringify({ query: sql }),
});
console.log("✓ schema installed");

try {
  await call(`/projects/${ref}/config/auth/third-party-auth`, {
    method: "POST",
    body: JSON.stringify({ oidc_issuer_url: issuerUrl }),
  });
  console.log("✓ OIDC provider added");
} catch (error) {
  if (String(error).includes("409")) {
    console.log("✓ OIDC provider already present");
  } else {
    throw error;
  }
}

const keys = await call(`/projects/${ref}/api-keys`);
const list = Array.isArray(keys) ? (keys as Array<Record<string, unknown>>) : [];
const publishable =
  list.find((key) => String(key.type ?? "").toLowerCase().includes("publishable")) ??
  list.find((key) => String(key.name ?? "").toLowerCase().includes("publishable")) ??
  list.find((key) => String(key.name ?? "").toLowerCase().includes("anon"));
const publishableKey =
  (publishable?.api_key as string | undefined) ??
  (publishable?.key as string | undefined) ??
  (publishable?.value as string | undefined);

if (!publishableKey) {
  console.warn(
    "Could not identify a publishable key in /api-keys. Copy it into .env.local manually.",
  );
  console.log(JSON.stringify(keys, null, 2).slice(0, 1000));
} else {
  console.log("✓ publishable key fetched");
}

const supabaseUrl = process.env.SUPABASE_URL ?? `https://${ref}.supabase.co`;
const store = new JsonStore(process.env.PROJECTS_FILE ?? ".data/projects.json");
await store.putProject({
  ref,
  supabaseUrl,
  publishableKey: publishableKey ?? "",
  issuerBase,
  status: "ready",
  createdAt: new Date().toISOString(),
});
console.log("✓ project registered in the local control-plane store");
console.log(`Issuer: ${issuerUrl}`);
