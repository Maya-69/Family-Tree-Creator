import { NextResponse } from "next/server";
import { resolveInviteToken, updatePersonDetails } from "@/lib/db/repository";
import {
  checkRateLimitDistributed,
  getClientIp,
} from "@/lib/security/rate-limit";
import { updatePersonSchema } from "@/lib/security/validation";

export async function PATCH(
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
      { error: "View-only links cannot edit profiles." },
      { status: 403 }
    );
  }

  const ip = getClientIp(request.headers);
  const rate = await checkRateLimitDistributed(
    `edit_person:${resolved.treeId}:${ip}`,
    60,
    15 * 60 * 1000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many edits. Please wait a few minutes." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = updatePersonSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid person details." },
      { status: 400 }
    );
  }

  try {
    await updatePersonDetails(resolved.treeId, resolved.role, parsed.data);
    return NextResponse.json(
      { ok: true },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Update failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
