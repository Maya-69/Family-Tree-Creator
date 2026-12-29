import Link from "next/link";
import {
  GitBranch,
  KeyRound,
  Layers,
  MessageCircle,
  Search,
  ShieldCheck,
  TreePine,
} from "lucide-react";
import { CreateTreeCard } from "@/components/home/CreateTreeCard";
import { HomeTourButton } from "@/components/tutorial/HomeTourButton";
import { isDatabaseConfigured } from "@/lib/db";
import { DEMO_TOKENS } from "@/lib/db/repository";
import { getCurrentSessionUser } from "@/lib/security/auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const cloudConfigured = isDatabaseConfigured();
  const session = await getCurrentSessionUser();

  return (
    <div className="min-h-screen bg-[#FAF8F3] text-slate-900">
      {/* Top Bar */}
      <header className="border-b border-slate-200/70 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-white shadow-xs">
              <TreePine className="h-5 w-5" />
            </div>
            <span className="text-base font-bold tracking-tight text-slate-900">
              KinWeave
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/dashboard"
              data-tour="dashboard-btn"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50"
            >
              <KeyRound className="h-3.5 w-3.5 text-teal-700" />
              {session ? `${session.displayName}'s Trees` : "Creator Sign In / My Trees"}
            </Link>
            {!cloudConfigured && (
              <Link
                href={`/t/${DEMO_TOKENS.admin}`}
                className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-900 transition hover:bg-teal-100"
              >
                Open Demo Tree
              </Link>
            )}
            <HomeTourButton />
          </div>
        </div>
      </header>

      {/* Main Hero */}
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-16">
        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7 kw-fade-up">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-100/80 px-3 py-1 text-xs font-bold text-teal-900">
              Built for Huge, Multi-Branch Families
            </span>
            <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
              Build one shared family tree —{" "}
              <span className="text-teal-700">together on WhatsApp.</span>
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
              Stop trying to type 200 relatives by yourself. Share one invite
              link in your family group: everyone adds themselves, their
              immediate family, and one common relative — KinWeave stitches
              branches automatically and keeps unbridged clusters waiting cleanly
              on the side.
            </p>

            {/* Demo banner when running locally without .env.local Supabase */}
            {!cloudConfigured && (
              <div className="mt-6 flex flex-col items-start justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 sm:flex-row sm:items-center">
                <div className="text-xs text-amber-950">
                  <strong className="font-bold">Local Preview Mode:</strong>{" "}
                  Explore the pre-seeded 3-generation demo family tree (including
                  a waiting branch &amp; relation finder) right now.
                </div>
                <Link
                  href={`/t/${DEMO_TOKENS.admin}`}
                  className="shrink-0 rounded-xl bg-amber-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-800"
                >
                  Try Demo Tree
                </Link>
              </div>
            )}

            {/* 4 Key Capabilities */}
            <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 kw-fade-up kw-delay-2">
              <FeatureCard
                icon={<MessageCircle className="h-5 w-5 text-emerald-700" />}
                title="1-Link WhatsApp Crowd-Sourcing"
                body="Relatives open the mobile link, upload a photo, and add their household in 60 seconds."
              />
              <FeatureCard
                icon={<GitBranch className="h-5 w-5 text-teal-700" />}
                title="Auto-Stitching & Waiting Tray"
                body="Exact & confident common relatives merge into the main chart; missing bridges wait neatly until added."
              />
              <FeatureCard
                icon={<Search className="h-5 w-5 text-sky-700" />}
                title="Zoom, Search & Relation Finder"
                body="Pan across generations, jump to anyone by name, and tap 'Set as Me' to see how every person is related to you."
              />
              <FeatureCard
                icon={<ShieldCheck className="h-5 w-5 text-violet-700" />}
                title="Privacy & Safety First"
                body="GPS/EXIF metadata is stripped from uploaded photos, fuzzy merges ask the creator first, and links are search-hidden."
              />
            </div>
          </div>

          <div className="lg:col-span-5 kw-fade-up kw-delay-1" data-tour="create-form">
            <CreateTreeCard />
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200/70 bg-white/60 py-6 text-center text-xs text-slate-500">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-4 px-4">
          <span className="inline-flex items-center gap-1">
            <Layers className="h-3.5 w-3.5" />
            Bipartite Union-DAG Engine
          </span>
          <span>·</span>
          <span>Mobile &amp; Desktop Responsive</span>
          <span>·</span>
          <span>Vercel + Supabase Ready</span>
        </div>
      </footer>
    </div>
  );
}

function FeatureCard({
  icon,
  title,
  body,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs transition duration-200 hover:-translate-y-0.5 hover:border-teal-200 hover:shadow-md">
      <div className="flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-50">
          {icon}
        </div>
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-slate-600">{body}</p>
    </div>
  );
}
