import type { Metadata } from "next";
import Link from "next/link";
import { TreeCanvas } from "@/components/tree/TreeCanvas";
import { getTreeBundle, resolveInviteToken } from "@/lib/db/repository";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Family Tree View — KinWeave",
  robots: { index: false, follow: false },
};

export default async function TreePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const resolved = await resolveInviteToken(token);
  const bundle = resolved
    ? await getTreeBundle(resolved.treeId, resolved.role)
    : null;

  if (!bundle) {
    return (
      <main className="flex flex-1 items-center justify-center p-6">
        <div className="max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">
            Family Tree Link Not Found
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            This invite link may be incorrect or revoked by the tree creator.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
          >
            Back to Home
          </Link>
        </div>
      </main>
    );
  }

  return <TreeCanvas token={token} initialBundle={bundle} />;
}
