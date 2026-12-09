import { describe, expect, it } from "vitest";
import {
  decryptTreeTokens,
  encryptTreeTokens,
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from "@/lib/security/auth";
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

describe("creator auth & token vault", () => {
  it("hashes and verifies passwords with scrypt", () => {
    const hash = hashPassword("SecretPass123!");
    expect(verifyPassword("SecretPass123!", hash)).toBe(true);
    expect(verifyPassword("WrongPass", hash)).toBe(false);
  });

  it("signs and verifies HMAC session tokens", () => {
    const token = signSessionToken({
      accountId: "acc_1",
      email: "maya@example.com",
      displayName: "Maya",
    });
    const decoded = verifySessionToken(token);
    expect(decoded?.accountId).toBe("acc_1");
    expect(decoded?.email).toBe("maya@example.com");
    expect(verifySessionToken(`${token}tampered`)).toBeNull();
  });

  it("encrypts and decrypts tree token sets via AES-256-GCM", () => {
    const original = {
      admin: "adm_123",
      contributor: "con_456",
      viewer: "viw_789",
    };
    const encrypted = encryptTreeTokens(original);
    expect(encrypted).not.toContain("adm_123");
    expect(decryptTreeTokens(encrypted)).toEqual(original);
  });
});
