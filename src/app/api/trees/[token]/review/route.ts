import { NextResponse } from "next/server";
import { performAdminReview, resolveInviteToken } from "@/lib/db/repository";
import {
  checkRateLimitDistributed,
  getClientIp,
} from "@/lib/security/rate-limit";
import { adminReviewActionSchema } from "@/lib/security/validation";

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const resolved = await resolveInviteToken(token);
  if (!resolved) {
    return NextResponse.json({ error: "Invalid tree link." }, { status: 404 });
  }

  if (resolved.role !== "admin") {
    return NextResponse.json(
      { error: "Admin link required to approve merges or connect branches." },
      { status: 403 }
    );
  }

  const ip = getClientIp(request.headers);
  const rate = await checkRateLimitDistributed(
    `review:${resolved.treeId}:${ip}`,
    90,
    15 * 60 * 1000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Rate limit reached. Please wait a few minutes." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = adminReviewActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid review action." },
      { status: 400 }
    );
  }

  try {
    await performAdminReview(resolved.treeId, parsed.data);
    return NextResponse.json(
      { ok: true },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Review action failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
