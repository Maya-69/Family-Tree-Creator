"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Camera,
  Check,
  Copy,
  MessageCircle,
  ShieldAlert,
  Sparkles,
} from "lucide-react";

interface CreatedResult {
  treeId: string;
  title: string;
  cloudMode: boolean;
  tokens: {
    admin: string;
    contributor: string;
    viewer: string;
  };
}

export function CreateTreeCard() {
  const [title, setTitle] = useState("");
  const [creatorName, setCreatorName] = useState("");
  const [creatorBirthDate, setCreatorBirthDate] = useState("");
  const [creatorBirthYear, setCreatorBirthYear] = useState("");
  const [creatorGender, setCreatorGender] = useState<
    "unspecified" | "female" | "male" | "nonbinary"
  >("unspecified");
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedResult | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  async function handlePhoto(file: File) {
    setUploading(true);
    setError(null);
    try {
      const ticketRes = await fetch("/api/uploads/ticket", { cache: "no-store" });
      const ticketData = await ticketRes.json().catch(() => ({}));
      if (!ticketRes.ok || typeof ticketData.ticket !== "string") {
        throw new Error(ticketData.error ?? "Could not start photo upload.");
      }
      const formData = new FormData();
      formData.append("token", "new-tree");
      formData.append("uploadTicket", ticketData.ticket);
      formData.append("file", file);
      const res = await fetch("/api/uploads/photo", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Photo upload failed");
      setPhotoUrl(data.photoUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Photo upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/trees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          creatorName: creatorName.trim(),
          creatorBirthDate: creatorBirthDate.trim() || null,
          creatorBirthYear: creatorBirthYear
            ? Number(creatorBirthYear)
            : creatorBirthDate && /^\d{4}/.test(creatorBirthDate)
              ? Number(creatorBirthDate.slice(0, 4))
              : null,
          creatorGender,
          creatorPhotoUrl: photoUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not create tree");
      setCreated(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create tree");
    } finally {
      setCreating(false);
    }
  }

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  }

  if (created) {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
    const adminUrl = `${origin}/t/${created.tokens.admin}`;
    const contribJoinUrl = `${origin}/t/${created.tokens.contributor}/join`;
    const viewerUrl = `${origin}/t/${created.tokens.viewer}`;
    const waHref = `https://wa.me/?text=${encodeURIComponent(
      `Help build our "${created.title}" family tree! Add yourself + immediate family here:\n${contribJoinUrl}`
    )}`;

    return (
      <div className="rounded-3xl border border-teal-200 bg-white p-6 shadow-xl sm:p-7">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-900">
          <Sparkles className="h-3.5 w-3.5" />
          Family Tree Ready
        </div>
        <h2 className="mt-3 text-xl font-bold text-slate-900">
          {created.title}
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          Save your Secret Admin Link privately, and share the WhatsApp link with your family group.
        </p>

        <div className="mt-4 space-y-3">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-900">
              1. WhatsApp Family Group Link (Add + View)
            </p>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                readOnly
                value={contribJoinUrl}
                className="min-w-0 flex-1 rounded-xl border border-emerald-200 bg-white px-2.5 py-2 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => copyText("contrib", contribJoinUrl)}
                className="rounded-xl bg-white px-3 py-2 text-xs font-semibold text-emerald-900 ring-1 ring-emerald-300"
              >
                {copied === "contrib" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2.5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4" />
              Send to Family WhatsApp
            </a>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-3.5">
            <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-amber-900">
              <ShieldAlert className="h-3.5 w-3.5" />
              2. Your Secret Admin Link (Bookmark This!)
            </p>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                readOnly
                value={adminUrl}
                className="min-w-0 flex-1 rounded-xl border border-amber-200 bg-white px-2.5 py-2 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => copyText("admin", adminUrl)}
                className="rounded-xl bg-white px-3 py-2 text-xs font-semibold text-amber-900 ring-1 ring-amber-300"
              >
                {copied === "admin" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              3. Read-Only Link
            </p>
            <div className="mt-1 flex items-center gap-2">
              <input
                readOnly
                value={viewerUrl}
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => copyText("viewer", viewerUrl)}
                className="rounded-xl bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200"
              >
                {copied === "viewer" ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
        </div>

        <Link
          href={`/t/${created.tokens.admin}`}
          className="mt-5 inline-flex w-full items-center justify-center rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-800"
        >
          Open My Family Tree Canvas
        </Link>
        <Link
          href={`/dashboard?claim=${encodeURIComponent(created.tokens.admin)}`}
          className="mt-2.5 inline-flex w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
        >
          Save links to a Creator Account (never lose them) →
        </Link>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleCreate}
      className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xl sm:p-7"
    >
      <h2 className="text-lg font-bold text-slate-900">
        Start Your Family Tree
      </h2>
      <p className="mt-1 text-xs text-slate-500">
        Takes 15 seconds — no account needed. Get instant share links for WhatsApp.
      </p>

      <div className="mt-4 space-y-3.5">
        <div>
          <label className="block text-xs font-semibold text-slate-700">
            Family Tree Name *
          </label>
          <input
            required
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. The Khan & Al-Mansoor Family"
            className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Your Name *
            </label>
            <input
              required
              type="text"
              value={creatorName}
              onChange={(e) => setCreatorName(e.target.value)}
              placeholder="e.g. Maya"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Gender (optional)
            </label>
            <select
              value={creatorGender}
              onChange={(e) =>
                setCreatorGender(
                  e.target.value as
                    | "unspecified"
                    | "female"
                    | "male"
                    | "nonbinary"
                )
              }
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
            >
              <option value="unspecified">Prefer not to say</option>
              <option value="female">Female</option>
              <option value="male">Male</option>
              <option value="nonbinary">Non-binary</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Birth Date (optional)
            </label>
            <input
              type="date"
              value={creatorBirthDate}
              onChange={(e) => {
                setCreatorBirthDate(e.target.value);
                if (/^\d{4}/.test(e.target.value)) {
                  setCreatorBirthYear(e.target.value.slice(0, 4));
                }
              }}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Birth Year (optional)
            </label>
            <input
              type="number"
              min={1000}
              max={new Date().getFullYear() + 1}
              value={creatorBirthYear}
              onChange={(e) => setCreatorBirthYear(e.target.value)}
              placeholder="e.g. 1998"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
            />
          </div>
        </div>

        <div className="flex items-center gap-3 pt-1">
          {photoUrl && (
            <Image
              src={photoUrl}
              alt="Creator preview"
              width={44}
              height={44}
              unoptimized
              className="h-11 w-11 rounded-full object-cover ring-2 ring-teal-500/30"
            />
          )}
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100">
            <Camera className="h-4 w-4" />
            {uploading ? "Uploading..." : photoUrl ? "Change Photo" : "Add Your Photo (optional)"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handlePhoto(file);
              }}
            />
          </label>
        </div>

        {error && (
          <p className="rounded-xl bg-rose-50 p-3 text-xs font-medium text-rose-700">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={creating || !title.trim() || !creatorName.trim()}
          className="w-full rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:opacity-40"
        >
          {creating ? "Creating Tree..." : "Create Tree & Generate WhatsApp Link"}
        </button>
      </div>
    </form>
  );
}
