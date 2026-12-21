import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getTreeBundle, resolveInviteToken } from "@/lib/db/repository";
import {
  MEDIA_COOKIE_NAME,
  mediaCookieOptions,
  readMediaAccessGrants,
  signMediaAccessCookie,
} from "@/lib/security/auth";
import {
  checkRateLimitDistributed,
  getClientIp,
} from "@/lib/security/rate-limit";

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const ip = getClientIp(request.headers);
  const rate = await checkRateLimitDistributed(
    `get_tree:${ip}`,
    240,
    15 * 60 * 1000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  const { token } = await context.params;
  const resolved = await resolveInviteToken(token);
  if (!resolved) {
    return NextResponse.json(
      { error: "This family tree link is invalid or has been revoked." },
      { status: 404 }
    );
  }

  const bundle = await getTreeBundle(resolved.treeId, resolved.role);
  if (!bundle) {
    return NextResponse.json({ error: "Tree not found." }, { status: 404 });
  }

  // Deterministic lightweight ETag over graph + submissions so live polling returns 304 when idle
  const etagInput = JSON.stringify({
    title: bundle.graph.title,
    root: bundle.graph.rootPersonId,
    p: bundle.graph.persons,
    u: bundle.graph.unions,
    lo: bundle.graph.layoutOverrides,
    s: bundle.submissions.map((s) => `${s.id}:${s.status}`),
  });
  const etag = `"${crypto.createHash("sha1").update(etagInput).digest("base64url").slice(0, 20)}"`;
  const ifNoneMatch = request.headers.get("if-none-match");
  if (ifNoneMatch && ifNoneMatch === etag) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        ETag: etag,
        "Cache-Control": "private, no-cache",
      },
    });
  }

  const grants = await readMediaAccessGrants();
  const res = NextResponse.json(bundle, {
    headers: {
      ETag: etag,
      "Cache-Control": "private, no-cache",
    },
  });
  if (!grants.treeIds.includes(resolved.treeId)) {
    res.cookies.set(
      MEDIA_COOKIE_NAME,
      signMediaAccessCookie({
        ...grants,
        treeIds: [...grants.treeIds, resolved.treeId],
      }),
      mediaCookieOptions()
    );
  }
  return res;
}
