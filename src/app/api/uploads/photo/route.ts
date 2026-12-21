import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/db";
import { resolveInviteToken } from "@/lib/db/repository";
import {
  MEDIA_COOKIE_NAME,
  mediaCookieOptions,
  readMediaAccessGrants,
  signMediaAccessCookie,
  verifyUploadTicket,
} from "@/lib/security/auth";
import { MAX_IMAGE_BYTES, sanitizeAvatarImage } from "@/lib/security/image";
import {
  checkRateLimitDistributed,
  getClientIp,
} from "@/lib/security/rate-limit";

const LOCAL_UPLOAD_DIR = path.join(process.cwd(), "data", "uploads");

export async function POST(request: Request) {
  const ip = getClientIp(request.headers);
  const rate = await checkRateLimitDistributed(`upload:${ip}`, 20, 15 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many uploads. Please wait a few minutes." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart form data." }, { status: 400 });
  }

  const token = formData.get("token");
  if (typeof token !== "string" || token.trim().length === 0) {
    return NextResponse.json(
      { error: "Upload token is required." },
      { status: 403 }
    );
  }

  let grantedTreeId: string | null = null;
  if (token === "new-tree") {
    const ticket = formData.get("uploadTicket");
    if (typeof ticket !== "string" || !verifyUploadTicket(ticket)) {
      return NextResponse.json(
        { error: "Upload session expired. Please retry selecting your photo." },
        { status: 403 }
      );
    }
    const newTreeRate = await checkRateLimitDistributed(
      `upload_new_tree:${ip}`,
      6,
      15 * 60 * 1000
    );
    if (!newTreeRate.allowed) {
      return NextResponse.json(
        { error: "Too many new-tree photo uploads. Please wait a few minutes." },
        { status: 429, headers: { "Retry-After": String(newTreeRate.retryAfterSeconds) } }
      );
    }
  } else {
    const resolved = await resolveInviteToken(token);
    if (!resolved || resolved.role === "viewer") {
      return NextResponse.json(
        { error: "Unauthorized upload token." },
        { status: 403 }
      );
    }
    grantedTreeId = resolved.treeId;
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Photo file is required." }, { status: 400 });
  }

  if (file.size > MAX_IMAGE_BYTES) {
    return NextResponse.json(
      { error: "Photo must be 4 MB or smaller." },
      { status: 413 }
    );
  }

  try {
    const rawBuffer = Buffer.from(await file.arrayBuffer());
    const clean = await sanitizeAvatarImage(rawBuffer);
    const filename = `${crypto.randomUUID()}.${clean.extension}`;

    const supabase = getSupabaseAdmin();
    if (supabase) {
      const bucket = process.env.SUPABASE_STORAGE_BUCKET || "tree-photos";
      const storagePath = `avatars/${filename}`;
      const { error } = await supabase.storage
        .from(bucket)
        .upload(storagePath, clean.buffer, {
          contentType: clean.contentType,
          upsert: false,
        });
      if (error) {
        return NextResponse.json(
          { error: `Storage upload failed: ${error.message}` },
          { status: 500 }
        );
      }
    } else {
      // Local dev fallback when Supabase Storage env vars are not yet set
      fs.mkdirSync(LOCAL_UPLOAD_DIR, { recursive: true });
      fs.writeFileSync(path.join(LOCAL_UPLOAD_DIR, filename), clean.buffer);
    }

    const grants = await readMediaAccessGrants();
    const nextGrants = {
      treeIds: grantedTreeId ? [...grants.treeIds, grantedTreeId] : grants.treeIds,
      filenames: [...grants.filenames, filename],
    };

    const res = NextResponse.json({ photoUrl: `/api/uploads/photo/${filename}` });
    res.cookies.set(
      MEDIA_COOKIE_NAME,
      signMediaAccessCookie(nextGrants),
      mediaCookieOptions()
    );
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Image processing failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
