import crypto from "node:crypto";

/**
 * Generates a high-entropy 256-bit URL-safe capability token.
 */
export function generateCapabilityToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

/**
 * Hashes a capability token with SHA-256 so raw tokens are never stored in Postgres.
 */
export function hashCapabilityToken(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

/**
 * Constant-time token hash comparison helper.
 */
export function verifyTokenHash(token: string, expectedHashHex: string): boolean {
  const actualHex = hashCapabilityToken(token);
  const a = Buffer.from(actualHex, "hex");
  const b = Buffer.from(expectedHashHex, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
