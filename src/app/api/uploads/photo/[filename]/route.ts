import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/db";
import { getPhotoOwnerInfo, resolveInviteToken } from "@/lib/db/repository";
import {
  getCurrentSessionUser,
  readMediaAccessGrants,
  verifyMediaAccessToken,
} from "@/lib/security/auth";

const FILENAME_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/i;
const LOCAL_UPLOAD_DIR = path.join(process.cwd(), "data", "uploads");

const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();
const ownerCache = new Map<
  string,
  { owner: { treeId: string; ownerAccountId: string | null } | null; expiresAt: number }
>();

async function isAuthorizedForPhoto(
  request: Request,
  filename: string
): Promise<boolean> {
  const grants = await readMediaAccessGrants();
  if (grants.filenames.includes(filename)) {
    return true;
  }

  const now = Date.now();
  let cachedOwner = ownerCache.get(filename);
  if (!cachedOwner || cachedOwner.expiresAt <= now) {
    const owner = await getPhotoOwnerInfo(filename);
    cachedOwner = { owner, expiresAt: now + 60 * 1000 };
    ownerCache.set(filename, cachedOwner);
    if (ownerCache.size > 4000) {
      for (const [k, v] of ownerCache.entries()) {
        if (v.expiresAt <= now) ownerCache.delete(k);
      }
    }
  }

  const owner = cachedOwner.owner;
  if (!owner) {
    return false;
  }

  if (grants.treeIds.includes(owner.treeId)) {
    return true;
  }

  const url = new URL(request.url);
  const mediaToken = url.searchParams.get("m");
  if (mediaToken && verifyMediaAccessToken(mediaToken) === owner.treeId) {
    return true;
  }

  const inviteToken = url.searchParams.get("t");
  if (inviteToken) {
    const resolved = await resolveInviteToken(inviteToken);
    if (resolved && resolved.treeId === owner.treeId) {
      return true;
    }
  }

  if (owner.ownerAccountId) {
    const session = await getCurrentSessionUser();
    if (session && session.accountId === owner.ownerAccountId) {
      return true;
    }
  }

  return false;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  if (!FILENAME_REGEX.test(filename)) {
    return NextResponse.json({ error: "Invalid filename." }, { status: 400 });
  }

  const allowed = await isAuthorizedForPhoto(request, filename);
  if (!allowed) {
    return NextResponse.json({ error: "Photo access denied." }, { status: 403 });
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
