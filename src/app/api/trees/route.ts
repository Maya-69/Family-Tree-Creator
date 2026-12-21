import { NextResponse } from "next/server";
import { createTree } from "@/lib/db/repository";
import {
  MEDIA_COOKIE_NAME,
  getCurrentSessionUser,
  mediaCookieOptions,
  readMediaAccessGrants,
  signMediaAccessCookie,
} from "@/lib/security/auth";
import {
  checkRateLimitDistributed,
  getClientIp,
} from "@/lib/security/rate-limit";
import { createTreeSchema } from "@/lib/security/validation";

export async function POST(request: Request) {
  const ip = getClientIp(request.headers);
  const rate = await checkRateLimitDistributed(
    `create_tree:${ip}`,
    12,
    60 * 60 * 1000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many trees created from this network. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = createTreeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input." },
      { status: 400 }
    );
  }

  try {
    const session = await getCurrentSessionUser();
    const result = await createTree(parsed.data, session?.accountId ?? null);
    const grants = await readMediaAccessGrants();
    const res = NextResponse.json(result, {
      status: 201,
      headers: { "Cache-Control": "private, no-store" },
    });
    res.cookies.set(
      MEDIA_COOKIE_NAME,
      signMediaAccessCookie({
        ...grants,
        treeIds: [...grants.treeIds, result.treeId],
      }),
      mediaCookieOptions()
    );
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create tree.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
