"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  KeyRound,
  Link2,
  LogOut,
  MailCheck,
  MessageCircle,
  Plus,
  RefreshCw,
  ShieldOff,
  Trash2,
  TreePine,
  User,
} from "lucide-react";
import type { AccountTreeSummary } from "@/lib/db/repository";
import type { SessionUser } from "@/lib/security/auth";

interface CreatorDashboardProps {
  initialAccount: SessionUser | null;
  initialTrees: AccountTreeSummary[];
  initialClaimToken?: string;
  initialResetToken?: string;
  initialVerifyToken?: string;
  initialEmailVerified?: boolean;
}

export function CreatorDashboard({
  initialAccount,
  initialTrees,
  initialClaimToken = "",
  initialResetToken = "",
  initialVerifyToken = "",
  initialEmailVerified = false,
}: CreatorDashboardProps) {
  const [account, setAccount] = useState<SessionUser | null>(initialAccount);
  const [trees, setTrees] = useState<AccountTreeSummary[]>(initialTrees);
  const [emailVerified, setEmailVerified] = useState(initialEmailVerified);
  const [mode, setMode] = useState<"login" | "register" | "forgot" | "reset">(
    initialResetToken ? "reset" : initialClaimToken ? "register" : "login"
  );

  // Auth fields
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetToken, setResetToken] = useState(initialResetToken);
  const [newPassword, setNewPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authMessage, setAuthMessage] = useState<string | null>(null);

  // Email verification
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);

  // Claim existing tree
  const [claimInput, setClaimInput] = useState(initialClaimToken);
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimMessage, setClaimMessage] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Per-tree management state
  const [manageError, setManageError] = useState<string | null>(null);
  const [manageMessage, setManageMessage] = useState<string | null>(null);
  const [managingTreeId, setManagingTreeId] = useState<string | null>(null);
  const [renamingTreeId, setRenamingTreeId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [deletingTreeId, setDeletingTreeId] = useState<string | null>(null);
  const [deleteConfirmDraft, setDeleteConfirmDraft] = useState("");

  useEffect(() => {
    if (!initialVerifyToken) return;
    let active = true;
    fetch("/api/auth/verify-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: initialVerifyToken }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok) {
          setVerifyError(data.error ?? "Email verification failed.");
        } else {
          setEmailVerified(true);
          setVerifyMessage(data.message ?? "Email verified!");
        }
      })
      .catch(() => {
        if (active) setVerifyError("Email verification request failed.");
      });
    return () => {
      active = false;
    };
  }, [initialVerifyToken]);

  async function refreshDashboard() {
    const res = await fetch("/api/auth/me", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    setAccount(data.account);
    setTrees(data.trees ?? []);
    setEmailVerified(Boolean(data.emailVerified));
  }

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    setAuthMessage(null);
    try {
      if (mode === "forgot") {
        const res = await fetch("/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: email.trim() }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? "Reset request failed.");
        setAuthMessage(data.message ?? "Check your email for a reset link.");
        return;
      }

      if (mode === "reset") {
        const res = await fetch("/api/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: resetToken.trim(), newPassword }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? "Password reset failed.");
        setAuthMessage(data.message ?? "Password updated! Please sign in.");
        setResetToken("");
        setNewPassword("");
        setMode("login");
        return;
      }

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

  async function handleSendVerification() {
    setVerifyBusy(true);
    setVerifyError(null);
    setVerifyMessage(null);
    try {
      const res = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not send verification.");
      setVerifyMessage(data.message ?? "Verification email sent.");
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : "Failed to send email.");
    } finally {
      setVerifyBusy(false);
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
          ? `Saved "${data.title}"! Your existing WhatsApp & View-Only links keep working unchanged (use Rotate Link below if you ever need fresh links).`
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

  async function runTreePatch(treeId: string, body: Record<string, unknown>, okText: string) {
    setManagingTreeId(treeId);
    setManageError(null);
    setManageMessage(null);
    try {
      const res = await fetch(`/api/dashboard/trees/${treeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not update tree.");
      setManageMessage(okText);
      setRenamingTreeId(null);
      await refreshDashboard();
    } catch (err) {
      setManageError(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setManagingTreeId(null);
    }
  }

  async function runDeleteTree(treeId: string) {
    setManagingTreeId(treeId);
    setManageError(null);
    setManageMessage(null);
    try {
      const res = await fetch(`/api/dashboard/trees/${treeId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmTitle: deleteConfirmDraft.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not delete tree.");
      setDeletingTreeId(null);
      setDeleteConfirmDraft("");
      setManageMessage("Family tree deleted permanently.");
      await refreshDashboard();
    } catch (err) {
      setManageError(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setManagingTreeId(null);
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
    typeof window !== "undefined"
      ? window.location.origin
      : "https://family-tree-creator-five.vercel.app";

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

        {verifyMessage && (
          <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
            {verifyMessage}
          </p>
        )}
        {verifyError && (
          <p className="mt-3 rounded-xl bg-rose-50 p-3 text-xs font-medium text-rose-700">
            {verifyError}
          </p>
        )}

        <div className="mt-4 flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setAuthError(null);
              setAuthMessage(null);
              setMode("login");
            }}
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
            onClick={() => {
              setAuthError(null);
              setAuthMessage(null);
              setMode("register");
            }}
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

          {mode !== "reset" && (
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
          )}

          {(mode === "login" || mode === "register") && (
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
          )}

          {mode === "reset" && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Reset Token *
                </label>
                <input
                  required
                  type="text"
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono text-xs outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  New Password * (6+ characters)
                </label>
                <input
                  required
                  minLength={6}
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
                />
              </div>
            </>
          )}

          {(mode === "login" || mode === "register") && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Existing Admin Link to Save (optional)
              </label>
              <input
                type="text"
                value={claimInput}
                onChange={(e) => setClaimInput(e.target.value)}
                placeholder="Paste your tree's Admin URL or token..."
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono text-xs outline-none focus:border-teal-600"
              />
            </div>
          )}

          {authError && (
            <p className="rounded-xl bg-rose-50 p-3 text-xs font-medium text-rose-700">
              {authError}
            </p>
          )}
          {authMessage && (
            <p className="rounded-xl bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
              {authMessage}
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
                : mode === "forgot"
                  ? "Send Reset Link"
                  : mode === "reset"
                    ? "Save New Password"
                    : "Sign In"}
          </button>

          {mode === "login" && (
            <button
              type="button"
              onClick={() => {
                setAuthError(null);
                setAuthMessage(null);
                setMode("forgot");
              }}
              className="w-full text-center text-xs font-semibold text-teal-800 hover:underline"
            >
              Forgot your password?
            </button>
          )}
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
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold text-slate-900">
                {account.displayName}&apos;s Saved Trees
              </h1>
              {emailVerified ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                  <CheckCircle2 className="h-3 w-3" />
                  Verified
                </span>
              ) : (
                <button
                  type="button"
                  disabled={verifyBusy}
                  onClick={handleSendVerification}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-200 disabled:opacity-50"
                >
                  <MailCheck className="h-3 w-3" />
                  {verifyBusy ? "Sending..." : "Verify email"}
                </button>
              )}
            </div>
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

      {verifyMessage && (
        <p className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
          {verifyMessage}
        </p>
      )}
      {verifyError && (
        <p className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
          {verifyError}
        </p>
      )}
      {manageMessage && (
        <p className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
          {manageMessage}
        </p>
      )}
      {manageError && (
        <p className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
          {manageError}
        </p>
      )}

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
            const busy = managingTreeId === tree.treeId;

            return (
              <div
                key={tree.treeId}
                className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      {tree.title}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {tree.memberCount} members · Created{" "}
                      {new Date(tree.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingTreeId(
                          renamingTreeId === tree.treeId ? null : tree.treeId
                        );
                        setRenameDraft(tree.title);
                        setDeletingTreeId(null);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Rename
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeletingTreeId(
                          deletingTreeId === tree.treeId ? null : tree.treeId
                        );
                        setDeleteConfirmDraft("");
                        setRenamingTreeId(null);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                    {adminUrl && (
                      <Link
                        href={`/t/${tree.tokens!.admin}`}
                        className="rounded-xl bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                      >
                        Open Admin Tree
                      </Link>
                    )}
                  </div>
                </div>

                {renamingTreeId === tree.treeId && (
                  <div className="mt-3 flex flex-col gap-2 rounded-2xl border border-teal-200 bg-teal-50/50 p-3 sm:flex-row">
                    <input
                      type="text"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-teal-600"
                    />
                    <button
                      type="button"
                      disabled={busy || renameDraft.trim().length < 2}
                      onClick={() =>
                        void runTreePatch(
                          tree.treeId,
                          { action: "rename", title: renameDraft.trim() },
                          `Renamed tree to "${renameDraft.trim()}".`
                        )
                      }
                      className="rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                    >
                      Save Name
                    </button>
                  </div>
                )}

                {deletingTreeId === tree.treeId && (
                  <div className="mt-3 space-y-2 rounded-2xl border border-rose-200 bg-rose-50/70 p-3">
                    <p className="text-xs font-semibold text-rose-900">
                      This permanently deletes &ldquo;{tree.title}&rdquo;, all members, and stored photos. Type the exact tree name to confirm:
                    </p>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        value={deleteConfirmDraft}
                        onChange={(e) => setDeleteConfirmDraft(e.target.value)}
                        placeholder={tree.title}
                        className="min-w-0 flex-1 rounded-xl border border-rose-300 bg-white px-3 py-1.5 text-xs outline-none"
                      />
                      <button
                        type="button"
                        disabled={busy || deleteConfirmDraft.trim() !== tree.title.trim()}
                        onClick={() => void runDeleteTree(tree.treeId)}
                        className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-40"
                      >
                        {busy ? "Deleting..." : "Confirm Permanent Delete"}
                      </button>
                    </div>
                  </div>
                )}

                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3">
                    <p className="text-[11px] font-bold text-emerald-900">
                      WhatsApp Family Link
                    </p>
                    <div className="mt-2 flex gap-1.5">
                      {contribUrl ? (
                        <>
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
                        </>
                      ) : (
                        <span className="flex-1 text-[11px] text-emerald-800/80">
                          Not active / legacy
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runTreePatch(
                            tree.treeId,
                            { action: "rotate_link", role: "contributor" },
                            "Generated a new WhatsApp Contributor link (previous link revoked)."
                          )
                        }
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-emerald-300/80 bg-white/80 px-2 py-1 text-[10px] font-semibold text-emerald-900 hover:bg-white disabled:opacity-50"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Rotate
                      </button>
                      {contribUrl && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runTreePatch(
                              tree.treeId,
                              { action: "revoke_link", role: "contributor" },
                              "WhatsApp Contributor link revoked."
                            )
                          }
                          className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-200 bg-white/80 px-2 py-1 text-[10px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                        >
                          <ShieldOff className="h-3 w-3" />
                          Revoke
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-3">
                    <p className="text-[11px] font-bold text-amber-900">
                      Secret Admin Link
                    </p>
                    {adminUrl && (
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
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runTreePatch(
                          tree.treeId,
                          { action: "rotate_link", role: "admin" },
                          "Generated a new Secret Admin link (previous admin link revoked)."
                        )
                      }
                      className="mt-2 inline-flex w-full items-center justify-center gap-1 rounded-lg border border-amber-300/80 bg-white/80 px-2 py-1 text-[10px] font-semibold text-amber-900 hover:bg-white disabled:opacity-50"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Rotate Admin Link
                    </button>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                    <p className="text-[11px] font-bold text-slate-700">
                      Read-Only Link
                    </p>
                    {viewerUrl ? (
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
                    ) : (
                      <p className="mt-2 text-[11px] text-slate-500">
                        Not active / legacy
                      </p>
                    )}
                    <div className="mt-2 flex gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runTreePatch(
                            tree.treeId,
                            { action: "rotate_link", role: "viewer" },
                            "Generated a new Read-Only link (previous link revoked)."
                          )
                        }
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-300/80 bg-white/80 px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-white disabled:opacity-50"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Rotate
                      </button>
                      {viewerUrl && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runTreePatch(
                              tree.treeId,
                              { action: "revoke_link", role: "viewer" },
                              "Read-Only link revoked."
                            )
                          }
                          className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-200 bg-white/80 px-2 py-1 text-[10px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                        >
                          <ShieldOff className="h-3 w-3" />
                          Revoke
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
