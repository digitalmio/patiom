export const MIN_ACCESS_TOKEN_TTL_SECONDS = 60;
export const MAX_ACCESS_TOKEN_TTL_SECONDS = 3600;

export function validateAccessTokenTtl(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new Error("Use a whole number of seconds.");
  }
  const ttl = value;
  if (ttl < MIN_ACCESS_TOKEN_TTL_SECONDS || ttl > MAX_ACCESS_TOKEN_TTL_SECONDS) {
    throw new Error("Access token lifetime must be between 60 and 3600 seconds.");
  }
  return ttl;
}
