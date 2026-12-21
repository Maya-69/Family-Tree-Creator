import Link from "next/link";
import { ArrowLeft, TreePine } from "lucide-react";
import { CreatorDashboard } from "@/components/home/CreatorDashboard";
import {
  getAccountVerificationStatus,
  listAccountTrees,
} from "@/lib/db/repository";
import { getCurrentSessionUser } from "@/lib/security/auth";

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ claim?: string; reset?: string; verify?: string }>;
}) {
  const { claim, reset, verify } = await searchParams;
  const session = await getCurrentSessionUser();
  const [trees, verification] = session
    ? await Promise.all([
        listAccountTrees(session.accountId),
        getAccountVerificationStatus(session.accountId),
      ])
    : [[], { emailVerified: false }];

  return (
    <div className="min-h-screen bg-[#FAF8F3] px-4 py-6 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-4xl">
        <div className="mb-6 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs ring-1 ring-slate-200 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Home
          </Link>
          <div className="flex items-center gap-1.5 text-sm font-bold text-teal-800">
            <TreePine className="h-4 w-4" />
            KinWeave
          </div>
        </div>

        <CreatorDashboard
          initialAccount={session}
          initialTrees={trees}
          initialClaimToken={claim ?? ""}
          initialResetToken={reset ?? ""}
          initialVerifyToken={verify ?? ""}
          initialEmailVerified={verification.emailVerified}
        />
      </div>
    </div>
  );
}
