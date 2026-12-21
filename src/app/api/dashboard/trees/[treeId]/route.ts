import { NextResponse } from "next/server";
import {
  deleteOwnedTree,
  renameOwnedTree,
  revokeTreeInviteLink,
  rotateTreeInviteLink,
  setOwnedTreeRootPerson,
} from "@/lib/db/repository";
import { getCurrentSessionUser } from "@/lib/security/auth";
import {
  checkRateLimitDistributed,
  getClientIp,
} from "@/lib/security/rate-limit";
import {
  dashboardTreeActionSchema,
  deleteTreeConfirmSchema,
} from "@/lib/security/validation";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ treeId: string }> }
) {
  const user = await getCurrentSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const ip = getClientIp(request.headers);
  const rate = await checkRateLimitDistributed(
    `dash_manage:${user.accountId}:${ip}`,
    40,
    15 * 60 * 1000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many management actions. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  const { treeId } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = dashboardTreeActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid action." },
      { status: 400 }
    );
  }

  try {
    const action = parsed.data;
    if (action.action === "rename") {
      await renameOwnedTree(treeId, user.accountId, action.title);
      return NextResponse.json({ ok: true });
    }
    if (action.action === "change_root") {
      await setOwnedTreeRootPerson(treeId, user.accountId, action.rootPersonId);
      return NextResponse.json({ ok: true });
    }
    if (action.action === "rotate_link") {
      const tokens = await rotateTreeInviteLink(treeId, action.role, user.accountId);
      return NextResponse.json({ ok: true, tokens });
    }
    if (action.action === "revoke_link") {
      const tokens = await revokeTreeInviteLink(treeId, action.role, user.accountId);
      return NextResponse.json({ ok: true, tokens });
    }
    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Action failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ treeId: string }> }
) {
  const user = await getCurrentSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const ip = getClientIp(request.headers);
  const rate = await checkRateLimitDistributed(
    `dash_delete:${user.accountId}:${ip}`,
    10,
    15 * 60 * 1000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many delete attempts. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  const { treeId } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = deleteTreeConfirmSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please type the exact tree name to confirm deletion." },
      { status: 400 }
    );
  }

  try {
    await deleteOwnedTree(treeId, user.accountId, parsed.data.confirmTitle);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not delete tree.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
