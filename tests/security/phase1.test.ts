import { describe, expect, it } from "vitest";
import {
  createMediaAccessToken,
  createUploadTicket,
  signMediaAccessCookie,
  verifyMediaAccessCookie,
  verifyMediaAccessToken,
  verifyUploadTicket,
} from "@/lib/security/auth";
import { withMediaToken } from "@/lib/security/media-url";
import { photoUrlSchema } from "@/lib/security/validation";

describe("Phase 1 security hardening", () => {
  it("restricts photoUrl strictly to local sanitized webp upload paths", () => {
    const valid = "/api/uploads/photo/123e4567-e89b-12d3-a456-426614174000.webp";
    expect(photoUrlSchema.safeParse(valid).success).toBe(true);
    expect(photoUrlSchema.safeParse(null).success).toBe(true);
    expect(photoUrlSchema.safeParse(undefined).success).toBe(true);

    expect(photoUrlSchema.safeParse("https://evil.example/a.webp").success).toBe(false);
    expect(photoUrlSchema.safeParse("javascript:alert(1)").success).toBe(false);
    expect(photoUrlSchema.safeParse("/api/uploads/photo/../../etc/passwd").success).toBe(false);
    expect(photoUrlSchema.safeParse("/api/uploads/photo/not-a-uuid.png").success).toBe(false);
  });

  it("validates short-lived upload tickets and rejects tampering", () => {
    const ticket = createUploadTicket();
    expect(verifyUploadTicket(ticket)).toBe(true);
    expect(verifyUploadTicket(`${ticket}x`)).toBe(false);
    expect(verifyUploadTicket("invalid.token")).toBe(false);
    expect(verifyUploadTicket(null)).toBe(false);
  });

  it("validates signed media access cookies and tree-scoped tokens", () => {
    const cookie = signMediaAccessCookie({
      treeIds: ["tree-a", "tree-b", "tree-a"],
      filenames: ["123e4567-e89b-12d3-a456-426614174000.webp"],
    });
    const parsed = verifyMediaAccessCookie(cookie);
    expect(parsed.treeIds).toEqual(["tree-a", "tree-b"]);
    expect(parsed.filenames).toEqual(["123e4567-e89b-12d3-a456-426614174000.webp"]);
    expect(verifyMediaAccessCookie(`${cookie}tamper`)).toEqual({
      treeIds: [],
      filenames: [],
    });

    const token = createMediaAccessToken("tree-xyz");
    expect(verifyMediaAccessToken(token)).toBe("tree-xyz");
    expect(verifyMediaAccessToken(`${token}a`)).toBeNull();
  });

  it("appends media token only to local photo upload paths", () => {
    expect(
      withMediaToken("/api/uploads/photo/123e4567-e89b-12d3-a456-426614174000.webp", "abc")
    ).toBe("/api/uploads/photo/123e4567-e89b-12d3-a456-426614174000.webp?m=abc");
    expect(withMediaToken("https://example.com/pic.jpg", "abc")).toBe(
      "https://example.com/pic.jpg"
    );
    expect(withMediaToken(null, "abc")).toBeNull();
  });
});
