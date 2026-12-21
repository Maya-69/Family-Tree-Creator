import { NextResponse } from "next/server";
import { createUploadTicket } from "@/lib/security/auth";
import {
  checkRateLimitDistributed,
  getClientIp,
} from "@/lib/security/rate-limit";

export async function GET(request: Request) {
  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    return NextResponse.json({ error: "Cross-origin ticket request denied." }, { status: 403 });
  }

  const ip = getClientIp(request.headers);
  const rate = await checkRateLimitDistributed(
    `upload_ticket:${ip}`,
    15,
    15 * 60 * 1000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many upload requests. Please wait a few minutes." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  return NextResponse.json(
    { ticket: createUploadTicket() },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
