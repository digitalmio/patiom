import { readFile } from "node:fs/promises";
import { config } from "dotenv";
import { createDbClient } from "./db";

config({ path: ".env.local" });

const connectionString = process.env.SUPABASE_DB_URL;
if (!connectionString) {
  console.error("SUPABASE_DB_URL is missing in .env.local");
  process.exit(1);
}

const sql = await readFile("packages/schema/sql/0001_zelko.sql", "utf8");
const client = createDbClient(connectionString);

await client.connect();
try {
  await client.query(sql);
  console.log("Applied packages/schema/sql/0001_zelko.sql");
} finally {
  await client.end();
}
