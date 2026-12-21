import { NextResponse } from "next/server";
import { resetPasswordWithToken } from "@/lib/db/repository";
import {
  checkRateLimitDistributed,
  getClientIp,
} from "@/lib/security/rate-limit";
import { resetPasswordSchema } from "@/lib/security/validation";

export async function POST(request: Request) {
  const ip = getClientIp(request.headers);
  const rate = await checkRateLimitDistributed(
    `auth_reset:${ip}`,
    10,
    15 * 60 * 1000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many reset attempts. Please wait a few minutes." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = resetPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid reset details." },
      { status: 400 }
    );
  }

  try {
    await resetPasswordWithToken(parsed.data.token, parsed.data.newPassword);
    return NextResponse.json({
      ok: true,
      message: "Password updated! You can now sign in with your new password.",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Reset failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
