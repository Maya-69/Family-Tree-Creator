import { NextResponse } from "next/server";
import { claimTreeForAccount } from "@/lib/db/repository";
import { getCurrentSessionUser } from "@/lib/security/auth";
import {
  checkRateLimitDistributed,
  getClientIp,
} from "@/lib/security/rate-limit";
import { claimTreeSchema } from "@/lib/security/validation";

export async function POST(request: Request) {
  const user = await getCurrentSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to your Creator Account first." },
      { status: 401 }
    );
  }

  const ip = getClientIp(request.headers);
  const rate = await checkRateLimitDistributed(
    `claim_tree:${user.accountId}:${ip}`,
    20,
    15 * 60 * 1000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many claim attempts. Please wait a few minutes." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = claimTreeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid admin link." },
      { status: 400 }
    );
  }

  try {
    const claimed = await claimTreeForAccount(
      user.accountId,
      parsed.data.adminToken
    );
    return NextResponse.json(claimed, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not claim tree.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
