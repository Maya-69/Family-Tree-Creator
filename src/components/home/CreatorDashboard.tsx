"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Check,
  Copy,
  KeyRound,
  Link2,
  LogOut,
  MessageCircle,
  Plus,
  TreePine,
  User,
} from "lucide-react";
import type { AccountTreeSummary } from "@/lib/db/repository";
import type { SessionUser } from "@/lib/security/auth";

interface CreatorDashboardProps {
  initialAccount: SessionUser | null;
  initialTrees: AccountTreeSummary[];
  initialClaimToken?: string;
}

export function CreatorDashboard({
  initialAccount,
  initialTrees,
  initialClaimToken = "",
}: CreatorDashboardProps) {
  const [account, setAccount] = useState<SessionUser | null>(initialAccount);
  const [trees, setTrees] = useState<AccountTreeSummary[]>(initialTrees);
  const [mode, setMode] = useState<"login" | "register">(
    initialClaimToken ? "register" : "login"
  );

  // Auth fields
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Claim existing tree
  const [claimInput, setClaimInput] = useState(initialClaimToken);
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimMessage, setClaimMessage] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  async function refreshDashboard() {
    const res = await fetch("/api/auth/me", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    setAccount(data.account);
    setTrees(data.trees ?? []);
  }

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    try {
      const endpoint =
        mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const payload =
        mode === "register"
          ? {
              email: email.trim(),
              password,
              displayName: displayName.trim(),
              claimAdminToken: claimInput.trim() || undefined,
            }
          : {
              email: email.trim(),
              password,
              claimAdminToken: claimInput.trim() || undefined,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Authentication failed.");
      setClaimInput("");
      await refreshDashboard();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleClaimTree(e: React.FormEvent) {
    e.preventDefault();
    if (!claimInput.trim()) return;
    setClaimBusy(true);
    setClaimError(null);
    setClaimMessage(null);
    try {
      const res = await fetch("/api/trees/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adminToken: claimInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not link tree.");
      setClaimMessage(
        data.legacyMissingShareLinks
          ? `Saved "${data.title}"! Your existing WhatsApp & View-Only links keep working unchanged (note: legacy trees don't store those links in the vault until rotated).`
          : `Saved "${data.title}" to your account!`
      );
      setClaimInput("");
      await refreshDashboard();
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : "Could not link tree.");
    } finally {
      setClaimBusy(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setAccount(null);
    setTrees([]);
  }

  async function copy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore clipboard error
    }
  }

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://family-tree-creator-five.vercel.app";

  if (!account) {
    return (
      <div className="mx-auto max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8">
        <div className="flex items-center gap-2 text-teal-800">
          <KeyRound className="h-5 w-5" />
          <h1 className="text-lg font-bold text-slate-900">
            Creator Account (Keep Your Links Safe)
          </h1>
        </div>
        <p className="mt-1.5 text-xs text-slate-600">
          Only tree creators need an account — your family members can still view
          and add branches from WhatsApp with zero login.
        </p>

        <div className="mt-4 flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setMode("login")}
            className={`flex-1 rounded-lg py-2 transition ${
              mode === "login"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-500"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setMode("register")}
            className={`flex-1 rounded-lg py-2 transition ${
              mode === "register"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-500"
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleAuthSubmit} className="mt-4 space-y-3">
          {mode === "register" && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Your Name *
              </label>
              <input
                required
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Maya"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Email *
            </label>
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Password * (6+ characters)
            </label>
            <input
              required
              minLength={6}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Existing Admin Link to Save (optional)
            </label>
            <input
              type="text"
              value={claimInput}
              onChange={(e) => setClaimInput(e.target.value)}
              placeholder="Paste your tree's Admin URL or token..."
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-mono outline-none focus:border-teal-600"
            />
          </div>

          {authError && (
            <p className="rounded-xl bg-rose-50 p-3 text-xs font-medium text-rose-700">
              {authError}
            </p>
          )}

          <button
            type="submit"
            disabled={authBusy}
            className="w-full rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {authBusy
              ? "Please wait..."
              : mode === "register"
                ? "Create Creator Account"
                : "Sign In"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-100 text-teal-800">
            <User className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              {account.displayName}&apos;s Saved Trees
            </h1>
            <p className="text-xs text-slate-500">{account.email}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
          >
            <Plus className="h-4 w-4" />
            New Tree
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Claim an older tree created before signing in */}
      <form
        onSubmit={handleClaimTree}
        className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Link2 className="h-4 w-4 text-teal-700" />
          Save an Existing Tree by Admin Link
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Created a tree before signing in? Paste its Secret Admin URL here once to keep all its links in your account forever.
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={claimInput}
            onChange={(e) => setClaimInput(e.target.value)}
            placeholder="https://.../t/your-admin-token"
            className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5 font-mono text-xs outline-none focus:border-teal-600"
          />
          <button
            type="submit"
            disabled={claimBusy || !claimInput.trim()}
            className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
          >
            {claimBusy ? "Saving..." : "Save to My Account"}
          </button>
        </div>
        {claimMessage && (
          <p className="mt-2 text-xs font-semibold text-emerald-700">
            {claimMessage}
          </p>
        )}
        {claimError && (
          <p className="mt-2 text-xs font-semibold text-rose-600">
            {claimError}
          </p>
        )}
      </form>

      {/* Saved Trees List */}
      {trees.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <TreePine className="mx-auto h-8 w-8 text-teal-700" />
          <p className="mt-2 text-sm font-bold text-slate-900">
            No trees saved yet
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Create a new family tree from Home, or paste an existing Admin link above.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {trees.map((tree) => {
            const adminUrl = tree.tokens?.admin
              ? `${origin}/t/${tree.tokens.admin}`
              : null;
            const contribUrl = tree.tokens?.contributor
              ? `${origin}/t/${tree.tokens.contributor}/join`
              : null;
            const viewerUrl = tree.tokens?.viewer
              ? `${origin}/t/${tree.tokens.viewer}`
              : null;
            const waHref = contribUrl
              ? `https://wa.me/?text=${encodeURIComponent(
                  `Join our "${tree.title}" family tree! Add yourself + immediate family here:\n${contribUrl}`
                )}`
              : null;

            return (
              <div
                key={tree.treeId}
                className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      {tree.title}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {tree.memberCount} members · Created{" "}
                      {new Date(tree.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  {adminUrl && (
                    <Link
                      href={`/t/${tree.tokens!.admin}`}
                      className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                    >
                      Open Admin Tree
                    </Link>
                  )}
                </div>

                {tree.tokens && (
                  <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {contribUrl && (
                      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3">
                        <p className="text-[11px] font-bold text-emerald-900">
                          WhatsApp Family Link
                        </p>
                        <div className="mt-2 flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => copy(`c_${tree.treeId}`, contribUrl)}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-900 ring-1 ring-emerald-200"
                          >
                            {copiedKey === `c_${tree.treeId}` ? (
                              <Check className="h-3.5 w-3.5" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            Copy
                          </button>
                          {waHref && (
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-center rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    )}

                    {adminUrl && (
                      <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-3">
                        <p className="text-[11px] font-bold text-amber-900">
                          Secret Admin Link
                        </p>
                        <button
                          type="button"
                          onClick={() => copy(`a_${tree.treeId}`, adminUrl)}
                          className="mt-2 inline-flex w-full items-center justify-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-200"
                        >
                          {copiedKey === `a_${tree.treeId}` ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          Copy Admin Link
                        </button>
                      </div>
                    )}

                    {viewerUrl && (
                      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                        <p className="text-[11px] font-bold text-slate-700">
                          Read-Only Link
                        </p>
                        <button
                          type="button"
                          onClick={() => copy(`v_${tree.treeId}`, viewerUrl)}
                          className="mt-2 inline-flex w-full items-center justify-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200"
                        >
                          {copiedKey === `v_${tree.treeId}` ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          Copy View Link
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
