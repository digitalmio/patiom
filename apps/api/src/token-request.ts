import { OauthError } from "@patiom/core";

export interface ParsedTokenRequest {
  grantType: string;
  clientId: string;
  clientSecret: string;
  scope: string;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export async function parseTokenRequest(request: Request): Promise<ParsedTokenRequest | null> {
  let clientId = "";
  let clientSecret = "";

  const authorization = request.headers.get("authorization");
  if (authorization && /^Basic\s+/i.test(authorization)) {
    const encoded = authorization.replace(/^Basic\s+/i, "").trim();
    let decoded: string;
    try {
      decoded = atob(encoded);
    } catch {
      return null;
    }
    const separator = decoded.indexOf(":");
    if (separator < 0) return null;
    clientId = safeDecode(decoded.slice(0, separator));
    clientSecret = safeDecode(decoded.slice(separator + 1));
  }

  let grantType = "";
  let scope = "";
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.toLowerCase().includes("application/x-www-form-urlencoded")) {
    const form = new URLSearchParams(await request.text());
    grantType = form.get("grant_type") ?? "";
    scope = form.get("scope") ?? "";
    if (!clientId) clientId = form.get("client_id") ?? "";
    if (!clientSecret) clientSecret = form.get("client_secret") ?? "";
  }

  return { grantType, clientId, clientSecret, scope };
}

export function oauthFailure(error: OauthError): Response {
  const headers: Record<string, string> =
    error.code === "invalid_client"
      ? { "www-authenticate": 'Basic realm="patiom"', "cache-control": "no-store" }
      : { "cache-control": "no-store" };
  return Response.json(error.toBody(), { status: error.status, headers });
}
