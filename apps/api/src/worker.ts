import { loadSigningKeys, parseRetiringJwks, publicJwks } from "@patiom/core";
import { createApp } from "./app";
import { D1Store, type D1DatabaseLike } from "./d1-store";
import { KvStore, type KvNamespaceLike } from "./kv-store";
import type { AppDeps } from "./types";

interface Env {
  SIGNING_KEY_JWK: string;
  SIGNING_RETIRING_JWKS?: string;
  BASE_DOMAIN?: string;
  BASE_DOMAINS?: string;
  PROJECTS: KvNamespaceLike;
  CONTROL_DB?: D1DatabaseLike;
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

let cached: {
  app: ReturnType<typeof createApp>;
  key: string;
  retiring: string;
} | null = null;

async function getApp(env: Env) {
  const retiring = env.SIGNING_RETIRING_JWKS ?? "";
  if (cached && cached.key === env.SIGNING_KEY_JWK && cached.retiring === retiring) {
    return cached.app;
  }

  const keys = await loadSigningKeys(env.SIGNING_KEY_JWK);
  const deps: AppDeps = {
    store: env.CONTROL_DB
      ? new D1Store(env.CONTROL_DB, env.PROJECTS)
      : new KvStore(env.PROJECTS),
    keys,
    publicJwks: publicJwks([keys], parseRetiringJwks(retiring)),
    baseDomains: (env.BASE_DOMAINS ?? env.BASE_DOMAIN ?? "patiom.run")
      .split(",")
      .map((domain) => domain.trim())
      .filter(Boolean),
    fetcher: (input, init) => fetch(input, init),
    now: () => Date.now(),
    log: (event) => console.log(JSON.stringify(event)),
  };

  const app = createApp(deps);
  cached = { app, key: env.SIGNING_KEY_JWK, retiring };
  return app;
}

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    if (!env.SIGNING_KEY_JWK || !env.PROJECTS) {
      return Response.json({ error: "api_misconfigured" }, { status: 500 });
    }
    const app = await getApp(env);
    return app.fetch(request, env, _ctx as never);
  },
};
