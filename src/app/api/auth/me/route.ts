import { NextResponse } from "next/server";
import {
  getAccountVerificationStatus,
  listAccountTrees,
} from "@/lib/db/repository";
import { getCurrentSessionUser } from "@/lib/security/auth";

export async function GET() {
  const user = await getCurrentSessionUser();
  if (!user) {
    return NextResponse.json(
      { account: null, trees: [], emailVerified: false },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const [trees, verification] = await Promise.all([
    listAccountTrees(user.accountId),
    getAccountVerificationStatus(user.accountId),
  ]);
  return NextResponse.json(
    { account: user, trees, emailVerified: verification.emailVerified },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
