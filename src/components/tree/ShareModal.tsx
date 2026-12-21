"use client";

import { useState } from "react";
import { Check, Copy, MessageCircle, Shield, X } from "lucide-react";
import type { InviteRole } from "@/lib/graph/types";
import type { TreeTokenSet } from "@/lib/security/auth";

interface ShareModalProps {
  open: boolean;
  treeTitle: string;
  currentToken: string;
  role: InviteRole;
  shareTokens?: TreeTokenSet | null;
  onClose: () => void;
}

export function ShareModal({
  open,
  treeTitle,
  currentToken,
  role,
  shareTokens,
  onClose,
}: ShareModalProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (!open) return null;

  const origin =
    typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";

  const contribToken =
    role === "admin"
      ? shareTokens?.contributor?.trim() || ""
      : role === "contributor"
        ? currentToken
        : "";
  const viewerToken =
    role === "admin"
      ? shareTokens?.viewer?.trim() || ""
      : role === "viewer"
        ? currentToken
        : "";

  const viewUrl = `${origin}/t/${currentToken}`;
  const viewerShareUrl = viewerToken ? `${origin}/t/${viewerToken}` : null;
  const joinUrl = contribToken ? `${origin}/t/${contribToken}/join` : null;

  const whatsappText = joinUrl
    ? encodeURIComponent(
        `Join our "${treeTitle}" family tree! Add yourself, your immediate family, and one common relative here:\n${joinUrl}`
      )
    : "";
  const whatsappUrl = joinUrl ? `https://wa.me/?text=${whatsappText}` : null;

  async function copy(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Fallback ignored
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 p-0 sm:items-center sm:p-4">
      <div className="w-full max-w-lg rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">
            Share {treeTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
            aria-label="Close share modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-1 text-sm text-slate-600">
          Send the quick-add link to your family WhatsApp group so everyone can
          add their own branch in under a minute.
        </p>

        {role !== "viewer" && joinUrl && whatsappUrl && (
          <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-900">
                WhatsApp Family Invite (Add + View)
              </span>
            </div>
            <p className="mt-1 truncate rounded-lg bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 ring-1 ring-emerald-200">
              {joinUrl}
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-4 w-4" />
                Share on WhatsApp
              </a>
              <button
                type="button"
                onClick={() => copy("join", joinUrl)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-900 hover:bg-emerald-50"
              >
                {copiedKey === "join" ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    Copy Link
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {role === "admin" && !joinUrl && (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900">
            This tree was created before link vault recovery was enabled. Existing WhatsApp &amp; View-Only links still work — use your Creator Dashboard to manage or rotate links anytime.
          </div>
        )}

        {role === "admin" && viewerShareUrl && (
          <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Read-Only Viewer Link
            </span>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                readOnly
                value={viewerShareUrl}
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-700"
              />
              <button
                type="button"
                onClick={() => copy("viewer", viewerShareUrl)}
                className="rounded-xl bg-white px-3 py-2 text-xs font-semibold text-slate-800 ring-1 ring-slate-200 hover:bg-slate-100"
              >
                {copiedKey === "viewer" ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
        )}

        <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
            {role === "admin" ? "Secret Admin Link (Private)" : `Tree Canvas Link (${role} role)`}
          </span>
          <div className="mt-1.5 flex items-center gap-2">
            <input
              readOnly
              value={viewUrl}
              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-700"
            />
            <button
              type="button"
              onClick={() => copy("view", viewUrl)}
              className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              {copiedKey === "view" ? "Copied" : "Copy"}
            </button>
          </div>
          {role === "admin" && (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-800">
              <Shield className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              Never share your Admin URL in group chats — use the WhatsApp Contributor or Read-Only Viewer link above.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
