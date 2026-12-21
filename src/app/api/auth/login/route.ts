import { NextResponse } from "next/server";
import { loginCreatorAccount } from "@/lib/db/repository";
import {
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  signSessionToken,
} from "@/lib/security/auth";
import {
  checkRateLimitDistributed,
  getClientIp,
} from "@/lib/security/rate-limit";
import { loginAccountSchema } from "@/lib/security/validation";

export async function POST(request: Request) {
  const ip = getClientIp(request.headers);
  const rate = await checkRateLimitDistributed(
    `auth_login:${ip}`,
    20,
    15 * 60 * 1000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts. Please wait a few minutes." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = loginAccountSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid credentials." },
      { status: 400 }
    );
  }

  try {
    const user = await loginCreatorAccount(
      parsed.data.email,
      parsed.data.password,
      parsed.data.claimAdminToken
    );
    const sessionToken = signSessionToken(user);
    const res = NextResponse.json({ account: user });
    res.cookies.set(SESSION_COOKIE_NAME, sessionToken, sessionCookieOptions());
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Login failed.";
    return NextResponse.json({ error: message }, { status: 401 });
  }
}
