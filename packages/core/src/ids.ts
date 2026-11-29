import { customAlphabet } from "nanoid";

const alphabet = "0123456789abcdefghijklmnopqrstuvwxyz";
const generate = customAlphabet(alphabet, 16);

export const ID_PREFIXES = ["ten", "pln", "cust", "cli", "key", "req", "tok"] as const;
export type IdPrefix = (typeof ID_PREFIXES)[number];

/** Prefixed NanoID, e.g. ten_4f9c2b7a1d0e3f5a. */
export function newId(prefix: IdPrefix): string {
  return `${prefix}_${generate()}`;
}

export function idHasPrefix(id: string, prefix: IdPrefix): boolean {
  return id.startsWith(`${prefix}_`);
}
