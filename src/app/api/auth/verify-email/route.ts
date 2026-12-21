import { NextResponse } from "next/server";
import {
  requestEmailVerification,
  verifyEmailWithToken,
} from "@/lib/db/repository";
import { getCurrentSessionUser } from "@/lib/security/auth";
import {
  checkRateLimitDistributed,
  getClientIp,
} from "@/lib/security/rate-limit";
import { verifyEmailSchema } from "@/lib/security/validation";

export async function POST(request: Request) {
  const ip = getClientIp(request.headers);
  const rate = await checkRateLimitDistributed(
    `auth_verify:${ip}`,
    12,
    15 * 60 * 1000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many verification requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  if (typeof body.token === "string" && body.token.trim().length > 0) {
    const parsed = verifyEmailSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid token." },
        { status: 400 }
      );
    }
    try {
      await verifyEmailWithToken(parsed.data.token);
      return NextResponse.json({ ok: true, message: "Email address verified!" });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Verification failed.";
      return NextResponse.json({ error: message }, { status: 400 });
    }
  }

  const user = await getCurrentSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const origin =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    new URL(request.url).origin;
  const result = await requestEmailVerification(user.accountId, origin);
  return NextResponse.json({
    ok: true,
    emailConfigured: result.provider !== "none",
    message:
      result.provider === "none"
        ? "Email sending is not configured yet (RESEND_API_KEY). Dev link logged on server console."
        : "Verification link sent to your email!",
  });
}
