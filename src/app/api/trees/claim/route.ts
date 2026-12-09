import { NextResponse } from "next/server";
import { claimTreeForAccount } from "@/lib/db/repository";
import { getCurrentSessionUser } from "@/lib/security/auth";
import { claimTreeSchema } from "@/lib/security/validation";

export async function POST(request: Request) {
  const user = await getCurrentSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to your Creator Account first." },
      { status: 401 }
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
