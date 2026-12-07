import { describe, expect, it } from "vitest";
import {
  generateCapabilityToken,
  hashCapabilityToken,
  verifyTokenHash,
} from "@/lib/security/tokens";

describe("capability tokens", () => {
  it("generates high-entropy url-safe tokens and verifies SHA-256 hashes", () => {
    const t1 = generateCapabilityToken();
    const t2 = generateCapabilityToken();
    expect(t1).not.toBe(t2);
    expect(t1.length).toBeGreaterThanOrEqual(40);
    expect(t1).toMatch(/^[A-Za-z0-9_-]+$/);

    const h1 = hashCapabilityToken(t1);
    expect(h1).toHaveLength(64);
    expect(verifyTokenHash(t1, h1)).toBe(true);
    expect(verifyTokenHash(t2, h1)).toBe(false);
  });
});
