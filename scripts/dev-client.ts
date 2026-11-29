import { config } from "dotenv";
import { createDbClient } from "./db";

config({ path: ".env.local" });

const connectionString = process.env.SUPABASE_DB_URL;
if (!connectionString) {
  console.error("SUPABASE_DB_URL is missing in .env.local");
  process.exit(1);
}

const userId = process.argv[2] ?? process.env.DEV_USER_ID;
const name = process.argv[3] ?? "Local dev client";
const scopes = (process.argv[4] ?? "read:items").split(",").map((scope) => scope.trim());

if (!userId) {
  console.error("Usage: pnpm dev-client <supabase-user-uuid> [name] [scope1,scope2]");
  process.exit(1);
}

const client = createDbClient(connectionString);

await client.connect();
try {
  await client.query("begin");
  await client.query("select set_config('request.jwt.claims', $1, true)", [
    JSON.stringify({ sub: userId, role: "authenticated" }),
  ]);
  await client.query("set local role authenticated");
  const result = await client.query(
    "select client_id, client_secret from patiom.create_client($1, $2)",
    [name, scopes],
  );
  await client.query("commit");
  const row = result.rows[0] as { client_id: string; client_secret: string };
  console.log(JSON.stringify(row, null, 2));
} catch (error) {
  await client.query("rollback").catch(() => undefined);
  throw error;
} finally {
  await client.end();
}
