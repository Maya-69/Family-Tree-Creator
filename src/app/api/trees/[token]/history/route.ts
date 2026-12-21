import { NextResponse } from "next/server";
import { listTreeAuditLogs, resolveInviteToken } from "@/lib/db/repository";
import {
  checkRateLimitDistributed,
  getClientIp,
} from "@/lib/security/rate-limit";

export async function GET(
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
      { error: "Admin link required to view tree history." },
      { status: 403 }
    );
  }

  const ip = getClientIp(request.headers);
  const rate = await checkRateLimitDistributed(
    `history:${resolved.treeId}:${ip}`,
    60,
    15 * 60 * 1000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many history requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  const logs = await listTreeAuditLogs(resolved.treeId, 40);
  return NextResponse.json(
    { logs },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
