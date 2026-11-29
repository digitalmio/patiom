import { loadSigningKeys, parseRetiringJwks, publicJwks } from "@patiom/core";
import { serve } from "@hono/node-server";
import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import { createApp } from "./app";
import { JsonStore } from "./json-store";
import type { AppDeps } from "./types";

config({
  path:
    process.env.PATIOM_ENV ??
    fileURLToPath(new URL("../../../.env.local", import.meta.url)),
});

const port = Number(process.env.PORT ?? "8787");
const baseDomains = (process.env.BASE_DOMAINS ?? process.env.BASE_DOMAIN ?? "patiom.dev")
  .split(",")
  .map((domain) => domain.trim())
  .filter(Boolean);
const privateJwk = process.env.SIGNING_KEY_JWK;
if (!privateJwk) {
  console.error(
    "SIGNING_KEY_JWK is missing. Run `pnpm keygen` and add the printed value to .env.local.",
  );
  process.exit(1);
}

const keys = await loadSigningKeys(privateJwk);
const projectFile =
  process.env.PROJECTS_FILE ??
  fileURLToPath(new URL("../../../.data/projects.json", import.meta.url));

const deps: AppDeps = {
  store: new JsonStore(projectFile),
  keys,
  publicJwks: publicJwks([keys], parseRetiringJwks(process.env.SIGNING_RETIRING_JWKS)),
  baseDomains,
  fetcher: (input, init) => fetch(input, init),
  now: () => Date.now(),
  log: (event) => console.log(JSON.stringify(event)),
};

const app = createApp(deps);

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Patiom API listening on http://localhost:${info.port}`);
  console.log(`  issuer:  http://<project-ref>.localhost:${info.port}`);
  console.log(`  admin:   http://api.localhost:${info.port}`);
});
