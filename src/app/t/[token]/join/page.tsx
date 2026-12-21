import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, TreePine } from "lucide-react";
import { JoinForm } from "@/components/submit/JoinForm";
import { getTreeBundle, resolveInviteToken } from "@/lib/db/repository";
import { withMediaToken } from "@/lib/security/media-url";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Add Yourself & Family — KinWeave",
  robots: { index: false, follow: false },
};

export default async function JoinTreePage({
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
          <h1 className="text-xl font-bold text-slate-900">Invalid Invite Link</h1>
          <p className="mt-2 text-sm text-slate-600">
            Please ask your family member for an updated WhatsApp invite link.
          </p>
        </div>
      </main>
    );
  }

  if (bundle.role === "viewer") {
    return (
      <main className="flex flex-1 items-center justify-center p-6">
        <div className="max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">View-Only Link</h1>
          <p className="mt-2 text-sm text-slate-600">
            This link is view-only. Ask the tree creator for the contributor link to add family members.
          </p>
          <Link
            href={`/t/${token}`}
            className="mt-5 inline-flex rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white"
          >
            View Tree
          </Link>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F3] px-4 py-6 sm:py-10">
      <div className="mx-auto max-w-xl">
        <div className="mb-5 flex items-center justify-between">
          <Link
            href={`/t/${token}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs ring-1 ring-slate-200 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to {bundle.graph.title}
          </Link>
          <div className="flex items-center gap-1.5 text-xs font-bold text-teal-800">
            <TreePine className="h-4 w-4" />
            KinWeave
          </div>
        </div>

        <JoinForm
          token={token}
          treeTitle={bundle.graph.title}
          rootPersonId={bundle.graph.rootPersonId}
          existingPersons={bundle.graph.persons.map((p) =>
            p.photoUrl
              ? { ...p, photoUrl: withMediaToken(p.photoUrl, bundle.mediaToken) }
              : p
          )}
          existingUnions={bundle.graph.unions}
        />
      </div>
    </div>
  );
}
