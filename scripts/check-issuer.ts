export {};

const issuer = process.argv[2];
if (!issuer) {
  console.error("Usage: pnpm issuer:check https://<ref>.patiom.run");
  process.exit(1);
}

const base = issuer.replace(/\/$/, "");
const discoveryUrl = `${base}/.well-known/openid-configuration`;
const discoveryResponse = await fetch(discoveryUrl);
if (!discoveryResponse.ok) {
  throw new Error(`Discovery ${discoveryUrl} -> ${discoveryResponse.status}`);
}
const discovery = (await discoveryResponse.json()) as Record<string, unknown>;
if (discovery.issuer !== base) {
  throw new Error(`Discovery issuer mismatch: ${String(discovery.issuer)} vs ${base}`);
}
console.log("✓ discovery");
console.log(`  token_endpoint: ${String(discovery.token_endpoint)}`);
console.log(`  jwks_uri:       ${String(discovery.jwks_uri)}`);
console.log(`  grants:         ${JSON.stringify(discovery.grant_types_supported)}`);

const jwksUrl = String(discovery.jwks_uri);
const jwksResponse = await fetch(jwksUrl);
if (!jwksResponse.ok) throw new Error(`JWKS ${jwksUrl} -> ${jwksResponse.status}`);
const jwks = (await jwksResponse.json()) as { keys?: Array<Record<string, unknown>> };
const keys = jwks.keys ?? [];
if (keys.length === 0) throw new Error("JWKS has no keys");
for (const key of keys) {
  if (key.kty === "oct") throw new Error("JWKS contains a symmetric key");
  if (!key.kid) throw new Error("JWKS key is missing kid");
}
console.log(`✓ JWKS (${keys.length} key${keys.length === 1 ? "" : "s"})`);
console.log(`  alg:            ${keys.map((key) => String(key.alg ?? "?")).join(", ")}`);

for (const path of ["/.well-known/jwks", "/.well-known/jwks.json", "/jwks", "/jwks.json"]) {
  const response = await fetch(`${base}${path}`);
  console.log(`  ${path}: ${response.status}`);
}
