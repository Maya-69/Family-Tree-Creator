import { NextResponse } from "next/server";
import { resolveInviteToken, submitBranch } from "@/lib/db/repository";
import {
  checkRateLimitDistributed,
  getClientIp,
} from "@/lib/security/rate-limit";
import { contributorSubmissionSchema } from "@/lib/security/validation";

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const resolved = await resolveInviteToken(token);
  if (!resolved) {
    return NextResponse.json({ error: "Invalid tree link." }, { status: 404 });
  }

  if (resolved.role === "viewer") {
    return NextResponse.json(
      { error: "This view-only link cannot add family members." },
      { status: 403 }
    );
  }

  const ip = getClientIp(request.headers);
  const rate = await checkRateLimitDistributed(
    `submit:${resolved.treeId}:${ip}`,
    30,
    15 * 60 * 1000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Rate limit reached. Please wait a few minutes before submitting again." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = contributorSubmissionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid submission fields." },
      { status: 400 }
    );
  }

  try {
    const result = await submitBranch(resolved.treeId, parsed.data);
    return NextResponse.json(result, {
      status: 201,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save submission.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
