import { config } from "dotenv";
import { createDbClient } from "./db";

config({ path: ".env.local" });

const connectionString = process.env.SUPABASE_DB_URL;
if (!connectionString) {
  console.error("SUPABASE_DB_URL is missing in .env.local");
  process.exit(1);
}

const TEST_USER = crypto.randomUUID();
const OTHER_USER = crypto.randomUUID();
const PLATFORM_OWNER = crypto.randomUUID();

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

const client = createDbClient(connectionString);
await client.connect();

async function asUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  await client.query("begin");
  try {
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId, role: "authenticated" }),
    ]);
    await client.query("set local role authenticated");
    const result = await fn();
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  }
}

async function asAnon<T>(fn: () => Promise<T>): Promise<T> {
  await client.query("begin");
  try {
    await client.query("set local role anon");
    const result = await fn();
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  }
}

try {
  // Clean any prior test data.
  const legacySchema = await client.query(
    "select 1 from pg_namespace where nspname = 'zelko'",
  );
  assert(legacySchema.rowCount === 0, "legacy zelko schema is gone");

  const legacyRpcs = await client.query(
    "select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'zelko_%'",
  );
  assert(legacyRpcs.rows.length === 0, "legacy zelko RPC aliases are gone");
  console.log("✓ patiom schema only");

  await client.query("delete from patiom.clients where user_id = $1", [TEST_USER]);
  await client.query("delete from patiom.clients where user_id = $1", [OTHER_USER]);
  await client.query("delete from auth.users where id = $1", [TEST_USER]);
  await client.query("delete from auth.users where id = $1", [OTHER_USER]);

  await client.query(
    `insert into auth.users
      (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
     values
      (null, $1, 'authenticated', 'authenticated', $2, now(), now(), now(),
       '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb)`,
    [TEST_USER, `smoke+${TEST_USER}@patiom.local`],
  );

  const created = await asUser(TEST_USER, async () => {
    const result = await client.query(
      "select client_id, client_secret from public.patiom_create_client($1, $2)",
      ["Schema smoke client", ["read:items", "read:orders"]],
    );
    return result.rows[0] as { client_id: string; client_secret: string };
  });
  assert(created.client_id.startsWith("cli_"), "client id prefix");
  assert(created.client_secret.startsWith("zcs_"), "client secret prefix");
  console.log("✓ create_client");

  const verified = await asAnon(async () => {
    const result = await client.query("select public.patiom_verify_client($1, $2) as result", [
      created.client_id,
      created.client_secret,
    ]);
    return result.rows[0].result as {
      user_id: string;
      email: string;
      scopes: string[];
    } | null;
  });
  assert(verified?.user_id === TEST_USER, "verify returns user");
  assert(verified?.scopes.includes("read:items"), "verify returns scopes");
  console.log("✓ verify_client");

  const wrong = await asAnon(async () => {
    const result = await client.query("select public.patiom_verify_client($1, $2) as result", [
      created.client_id,
      "wrong",
    ]);
    return result.rows[0].result as unknown;
  });
  assert(wrong === null, "wrong secret rejected");
  console.log("✓ wrong secret rejected");

  const ownerList = await asUser(TEST_USER, async () => {
    const result = await client.query("select id from public.patiom_list_clients()");
    return result.rows as Array<{ id: string }>;
  });
  assert(ownerList.some((row) => row.id === created.client_id), "owner can list");

  const otherList = await asUser(OTHER_USER, async () => {
    const result = await client.query("select id from public.patiom_list_clients()");
    return result.rows as Array<{ id: string }>;
  });
  assert(otherList.length === 0, "other user cannot list");
  console.log("✓ list isolation");

  const rotated = await asUser(TEST_USER, async () => {
    const result = await client.query("select client_id, client_secret from public.patiom_rotate_client($1)", [
      created.client_id,
    ]);
    return result.rows[0] as { client_id: string; client_secret: string } | undefined;
  });
  assert(rotated?.client_secret, "rotate returns a new secret");

  const oldSecret = await asAnon(async () => {
    const result = await client.query("select public.patiom_verify_client($1, $2) as result", [
      created.client_id,
      created.client_secret,
    ]);
    return result.rows[0].result as unknown;
  });
  assert(oldSecret === null, "old secret rejected after rotate");

  const newSecret = await asAnon(async () => {
    const result = await client.query("select public.patiom_verify_client($1, $2) as result", [
      created.client_id,
      rotated.client_secret,
    ]);
    return result.rows[0].result as unknown;
  });
  assert(newSecret !== null, "new secret works after rotate");
  console.log("✓ rotate_client");

  const usage = await asUser(TEST_USER, async () => {
    const result = await client.query(
      "select use_count from public.patiom_list_clients() where id = $1",
      [created.client_id],
    );
    return result.rows[0] as { use_count: number } | undefined;
  });
  assert((usage?.use_count ?? 0) >= 2, "use_count increments on token issuance");

  const tokenStats = await asUser(TEST_USER, async () => {
    const result = await client.query("select public.patiom_token_stats(30) as stats");
    return result.rows[0].stats as { total: number; activeClients: number };
  });
  assert(tokenStats.total >= 2, "token stats total counts issued tokens");
  assert(tokenStats.activeClients >= 1, "token stats counts active clients");
  console.log("✓ token usage stats");

  const revoked = await asUser(TEST_USER, async () => {
    const result = await client.query("select public.patiom_revoke_client($1) as revoked", [
      created.client_id,
    ]);
    return result.rows[0].revoked as boolean;
  });
  assert(revoked === true, "revoke returns true");

  const afterRevoke = await asAnon(async () => {
    const result = await client.query("select public.patiom_verify_client($1, $2) as result", [
      created.client_id,
      rotated.client_secret,
    ]);
    return result.rows[0].result as unknown;
  });
  assert(afterRevoke === null, "revoked client rejected");
  console.log("✓ revoke_client");

  // Dashboard owners are Patiom platform account ids, not auth.users rows.
  const platformClient = await asUser(PLATFORM_OWNER, async () => {
    const result = await client.query(
      "select client_id, client_secret from public.patiom_create_client($1, $2, $3)",
      ["Dashboard owner client", ["read:items"], "owner@example.com"],
    );
    return result.rows[0] as { client_id: string; client_secret: string };
  });
  assert(platformClient.client_id.startsWith("cli_"), "platform owner client created");

  const platformList = await asUser(PLATFORM_OWNER, async () => {
    const result = await client.query("select id from public.patiom_list_clients()");
    return result.rows as Array<{ id: string }>;
  });
  assert(
    platformList.some((row) => row.id === platformClient.client_id),
    "platform owner can list without an auth.users row",
  );

  const platformVerified = await asAnon(async () => {
    const result = await client.query("select public.patiom_verify_client($1, $2) as result", [
      platformClient.client_id,
      platformClient.client_secret,
    ]);
    return result.rows[0].result as { user_id: string; email: string } | null;
  });
  assert(platformVerified?.user_id === PLATFORM_OWNER, "platform owner id is the token subject");
  assert(platformVerified?.email === "owner@example.com", "customer email is stored");
  console.log("✓ platform owner without auth.users");

  await client.query("delete from patiom.audit where user_id = $1", [TEST_USER]);
  await client.query("delete from patiom.audit where user_id = $1", [OTHER_USER]);
  await client.query("delete from patiom.audit where user_id = $1", [PLATFORM_OWNER]);
  await client.query("delete from patiom.clients where user_id = $1", [TEST_USER]);
  await client.query("delete from patiom.clients where user_id = $1", [OTHER_USER]);
  await client.query("delete from patiom.clients where user_id = $1", [PLATFORM_OWNER]);
  await client.query("delete from auth.users where id = $1", [TEST_USER]);
  await client.query("delete from auth.users where id = $1", [OTHER_USER]);
  console.log("\nSchema smoke test passed.");
} finally {
  await client.end();
}
