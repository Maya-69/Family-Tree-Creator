import { NextResponse } from "next/server";
import { requestPasswordReset } from "@/lib/db/repository";
import {
  checkRateLimitDistributed,
  getClientIp,
} from "@/lib/security/rate-limit";
import { forgotPasswordSchema } from "@/lib/security/validation";

export async function POST(request: Request) {
  const ip = getClientIp(request.headers);
  const rate = await checkRateLimitDistributed(
    `auth_forgot:${ip}`,
    8,
    15 * 60 * 1000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many reset requests. Please try again shortly." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = forgotPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Enter a valid email." },
      { status: 400 }
    );
  }

  const origin =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    new URL(request.url).origin;
  const result = await requestPasswordReset(parsed.data.email, origin);

  // Always return a generic success message to prevent email enumeration
  return NextResponse.json({
    ok: true,
    emailConfigured: result.provider !== "none",
    message:
      result.provider === "none"
        ? "Password reset email provider is not configured on this server yet. Contact the administrator or configure RESEND_API_KEY."
        : "If an account exists for that email, a password reset link has been sent.",
  });
}
