import { NextResponse } from "next/server";
import { listAccountTrees } from "@/lib/db/repository";
import { getCurrentSessionUser } from "@/lib/security/auth";

export async function GET() {
  const user = await getCurrentSessionUser();
  if (!user) {
    return NextResponse.json(
      { account: null, trees: [] },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const trees = await listAccountTrees(user.accountId);
  return NextResponse.json(
    { account: user, trees },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
