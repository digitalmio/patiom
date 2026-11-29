import { readFile } from "node:fs/promises";
import { config } from "dotenv";
import { createDbClient } from "./db";

config({ path: ".env.local" });

const connectionString = process.env.SUPABASE_DB_URL;
if (!connectionString) {
  console.error("SUPABASE_DB_URL is missing in .env.local");
  process.exit(1);
}

const files = [
  "packages/schema/sql/0001_zelko.sql",
  "packages/schema/sql/0002_owner_ids.sql",
];
const client = createDbClient(connectionString);

await client.connect();
try {
  for (const file of files) {
    await client.query(await readFile(file, "utf8"));
    console.log(`Applied ${file}`);
  }
} finally {
  await client.end();
}
