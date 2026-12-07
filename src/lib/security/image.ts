import sharp from "sharp";

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB

export type AllowedImageFormat = "jpeg" | "png" | "webp";

/**
 * Verifies image magic bytes strictly (blocks SVG/HTML/scripts disguised with image extensions).
 */
export function detectImageMagicBytes(buf: Buffer): AllowedImageFormat | null {
  if (buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "png";
  }

  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }

  return null;
}

/**
 * Validates size & magic bytes, auto-orients, strips ALL EXIF/GPS metadata,
 * and re-encodes to a clean 512x512 WebP avatar buffer.
 */
export async function sanitizeAvatarImage(inputBuffer: Buffer): Promise<{
  buffer: Buffer;
  contentType: "image/webp";
  extension: "webp";
}> {
  if (inputBuffer.length === 0) {
    throw new Error("Uploaded file is empty.");
  }
  if (inputBuffer.length > MAX_IMAGE_BYTES) {
    throw new Error("Image exceeds the 4 MB size limit.");
  }

  const detected = detectImageMagicBytes(inputBuffer);
  if (!detected) {
    throw new Error("Unsupported image format. Only JPEG, PNG, and WebP photos are allowed.");
  }

  // Re-encoding without .withMetadata() strips all EXIF, IPTC, XMP, and GPS tags
  const output = await sharp(inputBuffer, { failOn: "error" })
    .rotate()
    .resize(512, 512, { fit: "cover", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();

  return {
    buffer: output,
    contentType: "image/webp",
    extension: "webp",
  };
}
