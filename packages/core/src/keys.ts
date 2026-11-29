import {
  SignJWT,
  calculateJwkThumbprint,
  exportJWK,
  generateKeyPair,
  importJWK,
  jwtVerify,
  type JWK,
  type JWTPayload,
} from "jose";
import { base64UrlDecode } from "./encoding";

/**
 * Supabase's third-party auth support requires an asymmetric signing key and
 * a `kid` header. ES256 (P-256) is the safest common choice.
 */
export type SigningAlg = "ES256";

export interface SigningKeys {
  kid: string;
  alg: SigningAlg;
  privateJwk: JWK;
  publicJwk: JWK;
}

export interface PublicJwk extends JWK {
  kid: string;
  alg: SigningAlg;
  use: "sig";
}

const ALG: SigningAlg = "ES256";

export async function generateSigningKeys(): Promise<SigningKeys> {
  const pair = await generateKeyPair(ALG, { crv: "P-256", extractable: true });
  const privateJwk = await exportJWK(pair.privateKey);
  const publicJwk = await exportJWK(pair.publicKey);
  const kid = await calculateJwkThumbprint(publicJwk, "sha256");
  return { kid, alg: ALG, privateJwk, publicJwk };
}

/**
 * Loads a private ES256 JWK from a Worker secret / env var and reconstructs
 * the public JWK. The private key never touches the database.
 */
export async function loadSigningKeys(privateJwkJson: string): Promise<SigningKeys> {
  const parsed = JSON.parse(privateJwkJson) as JWK;
  if (
    parsed.kty !== "EC" ||
    parsed.crv !== "P-256" ||
    typeof parsed.x !== "string" ||
    typeof parsed.y !== "string" ||
    typeof parsed.d !== "string"
  ) {
    throw new Error("SIGNING_KEY_JWK must be an ES256 (P-256) private JWK");
  }
  const publicJwk: JWK = { kty: "EC", crv: "P-256", x: parsed.x, y: parsed.y };
  const kid =
    typeof parsed.kid === "string" && parsed.kid.length > 0
      ? parsed.kid
      : await calculateJwkThumbprint(publicJwk, "sha256");
  return { kid, alg: ALG, privateJwk: parsed, publicJwk };
}

/** Public keys kept for verification after a rotation. */
export function parseRetiringJwks(raw: string | undefined): PublicJwk[] {
  if (!raw || raw.trim() === "") return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("SIGNING_RETIRING_JWKS must be a JSON array of public JWKs");
  }
  if (!Array.isArray(parsed)) {
    throw new Error("SIGNING_RETIRING_JWKS must be a JSON array of public JWKs");
  }
  return parsed.map((entry, index) => {
    const jwk = entry as JWK & { kid?: unknown };
    if (jwk.kty !== "EC" || jwk.crv !== "P-256" || typeof jwk.x !== "string" || typeof jwk.y !== "string") {
      throw new Error(`SIGNING_RETIRING_JWKS[${index}] is not an ES256 public JWK`);
    }
    if (typeof jwk.kid !== "string" || jwk.kid.length === 0) {
      throw new Error(`SIGNING_RETIRING_JWKS[${index}] is missing kid`);
    }
    return {
      kty: jwk.kty,
      crv: jwk.crv,
      x: jwk.x,
      y: jwk.y,
      kid: jwk.kid,
      alg: ALG,
      use: "sig",
    };
  });
}

export function publicJwks(keys: SigningKeys[], retiring: PublicJwk[] = []): PublicJwk[] {
  const active: PublicJwk[] = keys.map((key) => ({
    ...key.publicJwk,
    kid: key.kid,
    alg: ALG,
    use: "sig",
  }));
  const seen = new Set(active.map((key) => key.kid));
  return [...active, ...retiring.filter((key) => !seen.has(key.kid))];
}

export async function signJwt(args: {
  keys: SigningKeys;
  claims: JWTPayload;
  issuer: string;
  audience: string;
  subject: string;
  jti: string;
  ttlSeconds: number;
  now?: number;
}): Promise<string> {
  const issuedAt = args.now ?? Math.floor(Date.now() / 1000);
  const key = await importJWK(args.keys.privateJwk, args.keys.alg);
  return new SignJWT(args.claims)
    .setProtectedHeader({ alg: args.keys.alg, typ: "JWT", kid: args.keys.kid })
    .setIssuer(args.issuer)
    .setAudience(args.audience)
    .setSubject(args.subject)
    .setJti(args.jti)
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + args.ttlSeconds)
    .sign(key);
}

export async function verifyJwt(args: {
  token: string;
  publicJwk: JWK;
  issuer: string;
  audience: string;
  now?: number;
  clockToleranceSeconds?: number;
}): Promise<JWTPayload> {
  const { payload } = await jwtVerify(args.token, args.publicJwk, {
    algorithms: [ALG],
    issuer: args.issuer,
    audience: args.audience,
    clockTolerance: args.clockToleranceSeconds ?? 5,
    ...(args.now ? { currentDate: new Date(args.now * 1000) } : {}),
  });
  return payload;
}

function tokenKeyId(token: string): string | undefined {
  const [header] = token.split(".");
  if (!header) return undefined;
  try {
    const decoded = JSON.parse(new TextDecoder().decode(base64UrlDecode(header))) as {
      kid?: unknown;
    };
    return typeof decoded.kid === "string" ? decoded.kid : undefined;
  } catch {
    return undefined;
  }
}

/** Verifies against the active key plus any retiring keys, selected by `kid`. */
export async function verifyJwtWithKeySet(args: {
  token: string;
  publicJwks: PublicJwk[];
  issuer: string;
  audience: string;
  now?: number;
  clockToleranceSeconds?: number;
}): Promise<JWTPayload> {
  if (args.publicJwks.length === 0) throw new Error("no verification keys configured");
  const kid = tokenKeyId(args.token);
  const preferred = kid ? args.publicJwks.filter((key) => key.kid === kid) : [];
  const candidates = preferred.length > 0 ? preferred : args.publicJwks;

  let lastError: unknown;
  for (const key of candidates) {
    try {
      return await verifyJwt({ ...args, publicJwk: key });
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("invalid token");
}
