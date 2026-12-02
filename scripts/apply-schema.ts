import { readFile } from "node:fs/promises";
import { config } from "dotenv";
import { createDbClient } from "./db";

config({ path: ".env.local" });

const connectionString = process.env.SUPABASE_DB_URL;
if (!connectionString) {
  console.error("SUPABASE_DB_URL is missing in .env.local");
  process.exit(1);
}

// Order matters: 0003 renames an existing zelko schema before 0001 creates the
// final patiom objects. Fresh installs skip the rename and create patiom.
const files = [
  "packages/schema/sql/0003_patiom_schema.sql",
  "packages/schema/sql/0001_patiom.sql",
  "packages/schema/sql/0002_owner_ids.sql",
  "packages/schema/sql/0004_drop_zelko_aliases.sql",
  "packages/schema/sql/0005_client_usage.sql",
  "packages/schema/sql/0006_audit_events.sql",
];
const client = createDbClient(connectionString);

await client.connect();
try {
  await client.query("begin");
  for (const file of files) {
    await client.query(await readFile(file, "utf8"));
    console.log(`Applied ${file}`);
  }
  await client.query("commit");
} catch (error) {
  await client.query("rollback").catch(() => undefined);
  throw error;
} finally {
  await client.end();
}
