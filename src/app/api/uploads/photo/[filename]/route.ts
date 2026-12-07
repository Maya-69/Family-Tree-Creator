import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/db";

const FILENAME_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/i;
const LOCAL_UPLOAD_DIR = path.join(process.cwd(), "data", "uploads");

const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

export async function GET(
  _request: Request,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  if (!FILENAME_REGEX.test(filename)) {
    return NextResponse.json({ error: "Invalid filename." }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const now = Date.now();
    const cached = signedUrlCache.get(filename);
    if (cached && cached.expiresAt > now) {
      return NextResponse.redirect(cached.url, {
        headers: { "Cache-Control": "private, max-age=2400" },
      });
    }

    const bucket = process.env.SUPABASE_STORAGE_BUCKET || "tree-photos";
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrl(`avatars/${filename}`, 3600);
    if (error || !data?.signedUrl) {
      return NextResponse.json({ error: "Photo not found." }, { status: 404 });
    }

    signedUrlCache.set(filename, {
      url: data.signedUrl,
      expiresAt: now + 45 * 60 * 1000,
    });
    if (signedUrlCache.size > 2000) {
      for (const [k, v] of signedUrlCache.entries()) {
        if (v.expiresAt <= now) signedUrlCache.delete(k);
      }
    }

    return NextResponse.redirect(data.signedUrl, {
      headers: { "Cache-Control": "private, max-age=2400" },
    });
  }

  const localPath = path.join(LOCAL_UPLOAD_DIR, filename);
  if (!fs.existsSync(localPath)) {
    return NextResponse.json({ error: "Photo not found." }, { status: 404 });
  }

  const bytes = fs.readFileSync(localPath);
  return new NextResponse(bytes, {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
