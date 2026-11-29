import "@tanstack/react-start/server-only";
import { env } from "cloudflare:workers";

export function portalEnv() {
  return env;
}
