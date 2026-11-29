import { generateSigningKeys } from "@patiom/core";

const keys = await generateSigningKeys();
const privateJwk = { ...keys.privateJwk, kid: keys.kid };

console.log("ES256 signing key generated.\n");
console.log("Add this line to .env.local:\n");
console.log(`SIGNING_KEY_JWK='${JSON.stringify(privateJwk)}'`);
console.log("\nPublic JWK (for reference):\n");
console.log(JSON.stringify({ ...keys.publicJwk, kid: keys.kid, alg: "ES256", use: "sig" }, null, 2));
