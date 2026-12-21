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
    180,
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

  const grants = await readMediaAccessGrants();
  const res = NextResponse.json(bundle, {
    headers: { "Cache-Control": "private, no-store" },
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
