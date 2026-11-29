import { Client } from "pg";

/**
 * Supabase's pooler uses a certificate chain that node-postgres doesn't trust
 * by default in local scripts. Strip sslmode and opt out of chain validation
 * for CLI-only operations. The API itself never opens a Postgres connection.
 */
export function createDbClient(connectionString: string): Client {
  const url = new URL(connectionString);
  url.searchParams.delete("sslmode");
  return new Client({
    connectionString: url.toString(),
    ssl: { rejectUnauthorized: false },
  });
}
