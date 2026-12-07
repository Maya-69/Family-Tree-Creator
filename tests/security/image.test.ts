import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { detectImageMagicBytes, sanitizeAvatarImage } from "@/lib/security/image";

describe("image security pipeline", () => {
  it("rejects SVG/HTML XSS payloads even when disguised as an image", async () => {
    const svgBuffer = Buffer.from('<svg onload="alert(1)"></svg>', "utf8");
    expect(detectImageMagicBytes(svgBuffer)).toBeNull();
    await expect(sanitizeAvatarImage(svgBuffer)).rejects.toThrow(
      /Unsupported image format/
    );
  });

  it("strips EXIF/GPS metadata and re-encodes valid JPEG to WebP", async () => {
    const rawJpegWithExif = await sharp({
      create: {
        width: 800,
        height: 600,
        channels: 3,
        background: { r: 42, g: 120, b: 180 },
      },
    })
      .jpeg()
      .withExif({
        IFD0: { Artist: "Private Home Camera" },
        IFD2: { UserComment: "GPS-SECRET-LOCATION" },
      })
      .toBuffer();

    expect(detectImageMagicBytes(rawJpegWithExif)).toBe("jpeg");

    const sanitized = await sanitizeAvatarImage(rawJpegWithExif);
    expect(sanitized.contentType).toBe("image/webp");
    expect(detectImageMagicBytes(sanitized.buffer)).toBe("webp");

    const outMeta = await sharp(sanitized.buffer).metadata();
    expect(outMeta.format).toBe("webp");
    expect(outMeta.exif).toBeUndefined();
    expect(outMeta.width).toBeLessThanOrEqual(512);
    expect(outMeta.height).toBeLessThanOrEqual(512);
  });
});
