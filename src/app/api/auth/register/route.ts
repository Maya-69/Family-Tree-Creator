import { NextResponse } from "next/server";
import { registerCreatorAccount } from "@/lib/db/repository";
import {
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  signSessionToken,
} from "@/lib/security/auth";
import {
  checkRateLimitDistributed,
  getClientIp,
} from "@/lib/security/rate-limit";
import { registerAccountSchema } from "@/lib/security/validation";

export async function POST(request: Request) {
  const ip = getClientIp(request.headers);
  const rate = await checkRateLimitDistributed(
    `auth_register:${ip}`,
    10,
    15 * 60 * 1000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many registration attempts. Please try again shortly." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = registerAccountSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid account details." },
      { status: 400 }
    );
  }

  try {
    const user = await registerCreatorAccount(
      parsed.data.email,
      parsed.data.password,
      parsed.data.displayName,
      parsed.data.claimAdminToken
    );
    const sessionToken = signSessionToken(user);
    const res = NextResponse.json({ account: user }, { status: 201 });
    res.cookies.set(SESSION_COOKIE_NAME, sessionToken, sessionCookieOptions());
    return res;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not create account.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
