import { config } from "dotenv";
import { JsonStore } from "../apps/api/src/json-store";

config({ path: ".env.local" });

const ref = process.env.SUPABASE_REF;
const url = process.env.SUPABASE_URL;
const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
const issuerBase = process.env.ISSUER_BASE ?? process.env.BASE_DOMAIN ?? "patiom.dev";

if (!ref || !url) {
  console.error("SUPABASE_REF and SUPABASE_URL are required in .env.local");
  process.exit(1);
}
if (!publishableKey) {
  console.warn(
    "SUPABASE_PUBLISHABLE_KEY is empty. The token endpoint will return 503 until you add it.",
  );
}

const store = new JsonStore(process.env.PROJECTS_FILE ?? ".data/projects.json");
await store.putProject({
  ref,
  supabaseUrl: url,
  publishableKey: publishableKey ?? "",
  issuerBase,
  status: "ready",
  createdAt: new Date().toISOString(),
});

console.log(`Registered project ${ref}`);
console.log(`Issuer (production): https://${ref}.${issuerBase}`);
console.log(`Issuer (local):      http://${ref}.localhost:${process.env.PORT ?? "8787"}`);
console.log(`Supabase JWKS:       ${url.replace(/\/$/, "")}/auth/v1/.well-known/jwks.json`);
