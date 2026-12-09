"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { Camera, HelpCircle, X } from "lucide-react";
import type {
  AnchorRelationType,
  GenderOption,
  GraphState,
  PersonNode,
} from "@/lib/graph/types";

interface QuickAddModalProps {
  open: boolean;
  token: string;
  anchorPerson: PersonNode;
  relation: AnchorRelationType;
  graph: GraphState;
  onSuccess: () => Promise<void>;
  onClose: () => void;
}

export function QuickAddModal({
  open,
  token,
  anchorPerson,
  relation,
  graph,
  onSuccess,
  onClose,
}: QuickAddModalProps) {
  const [isUnknownName, setIsUnknownName] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [birthYear, setBirthYear] = useState("");
  const [gender, setGender] = useState<GenderOption>("unspecified");
  const [bio, setBio] = useState("");
  const [isLiving, setIsLiving] = useState(true);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  // Half-sibling / multi-union options
  const [sharedParentId, setSharedParentId] = useState<string>("");
  const [targetUnionId, setTargetUnionId] = useState<string>("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const personMap = useMemo(
    () => new Map(graph.persons.map((p) => [p.id, p])),
    [graph.persons]
  );

  // Known parents of anchor (for sibling full vs half-sibling selector)
  const anchorParents = useMemo(() => {
    const ids = new Set<string>();
    for (const u of graph.unions) {
      if (u.childIds.includes(anchorPerson.id)) {
        for (const pid of u.partnerIds) ids.add(pid);
      }
    }
    return Array.from(ids)
      .map((id) => personMap.get(id))
      .filter((p): p is PersonNode => Boolean(p));
  }, [graph.unions, anchorPerson.id, personMap]);

  // Existing unions of anchor (for adding child to specific marriage vs new/solo partner)
  const anchorUnions = useMemo(
    () => graph.unions.filter((u) => u.partnerIds.includes(anchorPerson.id)),
    [graph.unions, anchorPerson.id]
  );

  if (!open) return null;

  const titleByRelation: Record<AnchorRelationType, string> = {
    child_of_anchor: `Add Child of ${anchorPerson.displayName}`,
    spouse_of_anchor: `Add Spouse / Partner of ${anchorPerson.displayName}`,
    parent_of_anchor: `Add Parent of ${anchorPerson.displayName}`,
    sibling_of_anchor: `Add Sibling of ${anchorPerson.displayName}`,
  };

  async function handlePhoto(file: File) {
    setUploading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append("token", token);
      formData.append("file", file);
      const res = await fetch("/api/uploads/photo", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Photo upload failed.");
      setPhotoUrl(data.photoUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Photo upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!isUnknownName && !displayName.trim()) {
      setError("Enter a name or check 'Name unknown (empty leaf)'.");
      return;
    }

    const parsedYear = birthYear.trim()
      ? Number(birthYear.trim())
      : birthDate && /^\d{4}/.test(birthDate)
        ? Number(birthDate.slice(0, 4))
        : null;

    const maxY = new Date().getFullYear() + 1;
    if (parsedYear !== null && (parsedYear < 1000 || parsedYear > maxY)) {
      setError(`Birth year must be between 1000 and ${maxY}.`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/trees/${token}/quick-add`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          anchorPersonId: anchorPerson.id,
          relation,
          sharedParentId:
            relation === "sibling_of_anchor" && sharedParentId
              ? sharedParentId
              : null,
          targetUnionId:
            relation === "child_of_anchor" && targetUnionId
              ? targetUnionId
              : null,
          displayName: isUnknownName ? "" : displayName.trim(),
          isUnknownName,
          birthYear: parsedYear,
          birthDate: birthDate.trim() || null,
          gender,
          bio: bio.trim() || null,
          photoUrl,
          isLiving,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not add relative.");
      await onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add relative.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 p-0 sm:items-center sm:p-4">
      <form
        onSubmit={handleSubmit}
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">
            {titleByRelation[relation]}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
            aria-label="Close quick add"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3.5">
          {/* Empty / Unknown Leaf Toggle */}
          <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950">
            <input
              type="checkbox"
              checked={isUnknownName}
              onChange={(e) => setIsUnknownName(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-amber-700"
            />
            <span>
              <strong className="flex items-center gap-1 font-semibold">
                <HelpCircle className="h-3.5 w-3.5 text-amber-700" />
                Name unknown (add as empty placeholder leaf)
              </strong>
              <span className="mt-0.5 block text-[11px] text-amber-800">
                Creates an empty node you can attach other relatives to now and name later.
              </span>
            </span>
          </label>

          {/* Sibling: Same Parents vs Half-Sibling selector */}
          {relation === "sibling_of_anchor" && anchorParents.length >= 2 && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
              <label className="block text-xs font-semibold text-slate-800">
                Which parents do they share?
              </label>
              <select
                value={sharedParentId}
                onChange={(e) => setSharedParentId(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
              >
                <option value="">
                  Same parents ({anchorParents.map((p) => p.displayName).join(" & ")}) — Full Sibling
                </option>
                {anchorParents.map((parent) => (
                  <option key={parent.id} value={parent.id}>
                    Only {parent.displayName}&apos;s side (
                    {parent.gender === "female"
                      ? "Mom's side"
                      : parent.gender === "male"
                        ? "Dad's side"
                        : "Half-sibling"}
                    )
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Child: Which marriage / union selector if anchor has multiple or existing spouse */}
          {relation === "child_of_anchor" && anchorUnions.length >= 1 && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
              <label className="block text-xs font-semibold text-slate-800">
                Other parent / union
              </label>
              <select
                value={targetUnionId}
                onChange={(e) => setTargetUnionId(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
              >
                {anchorUnions.map((u) => {
                  const otherNames = u.partnerIds
                    .filter((id) => id !== anchorPerson.id)
                    .map((id) => personMap.get(id)?.displayName ?? "Partner");
                  return (
                    <option key={u.id} value={u.id}>
                      {otherNames.length > 0
                        ? `With ${otherNames.join(" & ")}`
                        : `Current single-parent branch (${anchorPerson.displayName})`}
                    </option>
                  );
                })}
                <option value="new_solo">
                  With a different / unknown partner (separate branch)
                </option>
              </select>
            </div>
          )}

          {/* Photo upload */}
          {!isUnknownName && (
            <div className="flex items-center gap-3">
              {photoUrl ? (
                <Image
                  src={photoUrl}
                  alt="Preview"
                  width={48}
                  height={48}
                  unoptimized
                  className="h-12 w-12 rounded-full object-cover ring-2 ring-teal-500/30"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                  <Camera className="h-5 w-5" />
                </div>
              )}
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                <Camera className="h-3.5 w-3.5" />
                {uploading ? "Uploading..." : photoUrl ? "Change Photo" : "Upload Photo"}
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
          )}

          {!isUnknownName && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Full Name *
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Tariq Khan"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
              />
            </div>
          )}

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">
                Birth Date
              </label>
              <input
                type="date"
                value={birthDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setBirthDate(val);
                  if (val && /^\d{4}/.test(val)) setBirthYear(val.slice(0, 4));
                }}
                className="mt-1 w-full rounded-xl border border-slate-200 px-2 py-2 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">
                Birth Year
              </label>
              <input
                type="number"
                min={1000}
                max={new Date().getFullYear() + 1}
                value={birthYear}
                onChange={(e) => setBirthYear(e.target.value)}
                placeholder="1995"
                className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">
                Gender
              </label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as GenderOption)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs outline-none focus:border-teal-600"
              >
                <option value="unspecified">Unspecified</option>
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="nonbinary">Non-binary</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Short note / city (optional)"
              className="col-span-2 rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-teal-600"
            />
            <label className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] font-medium text-slate-700">
              <input
                type="checkbox"
                checked={!isLiving}
                onChange={(e) => setIsLiving(!e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-teal-700"
              />
              Deceased
            </label>
          </div>

          {error && (
            <p className="rounded-xl bg-rose-50 p-2.5 text-xs font-medium text-rose-700">
              {error}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {submitting ? "Adding..." : "Add to Tree"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
