import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCb) as (
  password: string,
  salt: Buffer,
  keylen: number,
) => Promise<Buffer>;

/** The shortest password we will accept. Length beats character classes. */
export const MIN_PASSWORD = 8;

/**
 * scrypt from the standard library — no native build step, and a memory-hard
 * KDF rather than a bare hash. Stored as `scrypt$<salt hex>$<key hex>` so the
 * parameters travel with the digest and can be changed later.
 */
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string | null) {
  if (!stored) return false;

  const [scheme, saltHex, keyHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !keyHex) return false;

  const expected = Buffer.from(keyHex, "hex");
  const actual = await scrypt(password, Buffer.from(saltHex, "hex"), expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** How long a reset link stays good. */
export const RESET_TTL_MINUTES = 60;

/**
 * A reset token and the digest to store for it. Only the digest is written
 * down; the raw token exists in the emailed link and nowhere else.
 */
export function makeResetToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashResetToken(token) };
}

export function hashResetToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
