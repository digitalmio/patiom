import { createServer } from "node:http";

const PORT = Number(process.env.MOCK_PORT ?? "9999");
const USER_ID = "11111111-1111-4111-8111-111111111111";

const server = createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  const raw = Buffer.concat(chunks).toString("utf8");
  const body = raw ? JSON.parse(raw) : null;
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);

  function json(status: number, value: unknown) {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(value));
  }

  if (url.pathname === "/rest/v1/rpc/patiom_verify_client") {
    if (body?.p_client_id === "cli_test" && body?.p_client_secret === "secret") {
      return json(200, {
        user_id: USER_ID,
        email: "dev@example.com",
        scopes: ["read:items", "read:orders"],
      });
    }
    return json(200, null);
  }

  if (url.pathname === "/rest/v1/rpc/patiom_create_client") {
    return json(200, [{ client_id: "cli_new", client_secret: "zcs_new" }]);
  }
  if (url.pathname === "/rest/v1/rpc/patiom_list_clients") {
    return json(200, [
      {
        id: "cli_new",
        name: "Mock client",
        scopes: ["read:items"],
        created_at: new Date().toISOString(),
        last_used_at: null,
        revoked_at: null,
      },
    ]);
  }
  if (url.pathname === "/rest/v1/rpc/patiom_revoke_client") return json(200, true);
  if (url.pathname === "/rest/v1/rpc/patiom_rotate_client") {
    return json(200, [{ client_id: body?.p_id ?? "cli_new", client_secret: "zcs_rotated" }]);
  }

  json(404, { error: "not_found", path: url.pathname });
});

server.listen(PORT, () => {
  console.log(`Mock Supabase RPC listening on http://127.0.0.1:${PORT}`);
});
