import { NextResponse } from "next/server";
import { getTreeBundle, resolveInviteToken } from "@/lib/db/repository";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const resolved = await resolveInviteToken(token);
  if (!resolved) {
    return NextResponse.json(
      { error: "This family tree link is invalid or has been revoked." },
      { status: 404 }
    );
  }

  const bundle = await getTreeBundle(resolved.treeId, resolved.role);
  if (!bundle) {
    return NextResponse.json({ error: "Tree not found." }, { status: 404 });
  }

  return NextResponse.json(bundle, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
