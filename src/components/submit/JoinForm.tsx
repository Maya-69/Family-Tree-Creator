"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { computeLineageBuckets } from "@/lib/graph/kinship";
import {
  describePersonContext,
  getDuplicateNameSet,
  isUnnamedNode,
  resolveDisplayTitle,
} from "@/lib/graph/labels";
import { normalizeName, searchPersons } from "@/lib/graph/matcher";
import type {
  AnchorRelationType,
  GenderOption,
  GraphState,
  PersonNode,
  UnionNode,
} from "@/lib/graph/types";

interface RelativeDraft {
  tempId: string;
  displayName: string;
  relationToSelf: "parent" | "spouse" | "sibling" | "child";
  birthYear: string;
  birthDate: string;
  gender: GenderOption;
  bio: string;
  photoUrl: string | null;
  uploadingPhoto: boolean;
  isLiving: boolean;
}

interface JoinFormProps {
  token: string;
  treeTitle: string;
  rootPersonId?: string | null;
  existingPersons: PersonNode[];
  existingUnions?: UnionNode[];
}

function parseOptionalYear(raw: string, birthDate: string): number | null {
  const trimmed = raw.trim();
  if (trimmed) {
    const n = Number(trimmed);
    return Number.isInteger(n) ? n : null;
  }
  if (birthDate && /^\d{4}/.test(birthDate)) {
    return Number(birthDate.slice(0, 4));
  }
  return null;
}

export function JoinForm({
  token,
  treeTitle,
  rootPersonId = null,
  existingPersons,
  existingUnions = [],
}: JoinFormProps) {
  const [rootId, setRootId] = useState<string | null>(rootPersonId);
  const [personsList, setPersonsList] = useState<PersonNode[]>(existingPersons);
  const [unionsList, setUnionsList] = useState<UnionNode[]>(existingUnions);
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: Primary person being added
  const [displayName, setDisplayName] = useState("");
  const [birthYear, setBirthYear] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [gender, setGender] = useState<GenderOption>("unspecified");
  const [bio, setBio] = useState("");
  const [isLiving, setIsLiving] = useState(true);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [step1Error, setStep1Error] = useState<string | null>(null);

  // Step 2: Immediate household
  const [relatives, setRelatives] = useState<RelativeDraft[]>([]);
  const [step2Error, setStep2Error] = useState<string | null>(null);

  // Step 3: Common anchor / unlinked staging
  const [subjectTempId, setSubjectTempId] = useState("self");
  const [anchorRelation, setAnchorRelation] =
    useState<AnchorRelationType>("child_of_anchor");
  const [anchorMode, setAnchorMode] = useState<"search" | "typed" | "unlinked">(
    personsList.length > 0 ? "search" : "unlinked"
  );
  const [anchorQuery, setAnchorQuery] = useState("");
  const [selectedAnchor, setSelectedAnchor] = useState<PersonNode | null>(null);
  const [sharedParentId, setSharedParentId] = useState("");
  const [typedAnchorName, setTypedAnchorName] = useState("");
  const [typedAnchorBirthYear, setTypedAnchorBirthYear] = useState("");

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    status: string;
    message: string;
  } | null>(null);

  const currentGraph: GraphState = useMemo(
    () => ({
      treeId: "",
      title: treeTitle,
      rootPersonId: rootId,
      persons: personsList,
      unions: unionsList,
    }),
    [treeTitle, rootId, personsList, unionsList]
  );

  const duplicateNames = useMemo(
    () => getDuplicateNameSet(personsList),
    [personsList]
  );

  const lineageBuckets = useMemo(
    () => (rootId ? computeLineageBuckets(currentGraph, rootId) : undefined),
    [currentGraph, rootId]
  );

  const filteredAnchors = useMemo(
    () => searchPersons(personsList, anchorQuery, 8),
    [personsList, anchorQuery]
  );

  const typedBridgeMatches = useMemo(() => {
    const q = typedAnchorName.trim();
    if (anchorMode !== "typed" || q.length < 2) return [];
    return searchPersons(personsList, q, 4);
  }, [anchorMode, personsList, typedAnchorName]);

  const selectedAnchorParents = useMemo(() => {
    if (!selectedAnchor) return [];
    const map = new Map(personsList.map((p) => [p.id, p]));
    const parentIds = new Set<string>();
    for (const u of unionsList) {
      if (u.childIds.includes(selectedAnchor.id)) {
        for (const pid of u.partnerIds) parentIds.add(pid);
      }
    }
    return Array.from(parentIds)
      .map((id) => map.get(id))
      .filter((p): p is PersonNode => Boolean(p));
  }, [selectedAnchor, personsList, unionsList]);

  async function uploadPhotoFile(file: File): Promise<string> {
    const formData = new FormData();
    formData.append("token", token);
    formData.append("file", file);
    const res = await fetch("/api/uploads/photo", {
      method: "POST",
      body: formData,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? "Upload failed.");
    return data.photoUrl as string;
  }

  async function handleSelfPhotoUpload(file: File) {
    setUploadingPhoto(true);
    setStep1Error(null);
    try {
      const url = await uploadPhotoFile(file);
      setPhotoUrl(url);
    } catch (err) {
      setStep1Error(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleRelativePhotoUpload(tempId: string, file: File) {
    setRelatives((prev) =>
      prev.map((r) => (r.tempId === tempId ? { ...r, uploadingPhoto: true } : r))
    );
    setStep2Error(null);
    try {
      const url = await uploadPhotoFile(file);
      setRelatives((prev) =>
        prev.map((r) =>
          r.tempId === tempId ? { ...r, photoUrl: url, uploadingPhoto: false } : r
        )
      );
    } catch (err) {
      setStep2Error(err instanceof Error ? err.message : "Photo upload failed.");
      setRelatives((prev) =>
        prev.map((r) =>
          r.tempId === tempId ? { ...r, uploadingPhoto: false } : r
        )
      );
    }
  }

  function addRelativeRow() {
    setRelatives((prev) => [
      ...prev,
      {
        tempId: `rel_${Date.now()}_${prev.length}`,
        displayName: "",
        relationToSelf: "parent",
        birthYear: "",
        birthDate: "",
        gender: "unspecified",
        bio: "",
        photoUrl: null,
        uploadingPhoto: false,
        isLiving: true,
      },
    ]);
  }

  function validateStep1AndAdvance() {
    setStep1Error(null);
    const y = parseOptionalYear(birthYear, birthDate);
    const maxY = new Date().getFullYear() + 1;
    if (y !== null && (y < 1000 || y > maxY)) {
      setStep1Error(`Birth year must be between 1000 and ${maxY}.`);
      return;
    }
    setStep(2);
  }

  function validateStep2AndAdvance() {
    setStep2Error(null);
    const maxY = new Date().getFullYear() + 1;
    for (const rel of relatives) {
      const y = parseOptionalYear(rel.birthYear, rel.birthDate);
      if (y !== null && (y < 1000 || y > maxY)) {
        setStep2Error(
          `${rel.displayName || "Relative"}'s birth year must be between 1000 and ${maxY}.`
        );
        return;
      }
    }
    setStep(3);
  }

  async function handleSubmit() {
    setSubmitError(null);

    if (anchorMode === "search" && !selectedAnchor) {
      setSubmitError(
        "Pick an existing tree member above, or switch to 'Save Unlinked' if the in-between relative isn't added yet."
      );
      return;
    }

    if (anchorMode === "typed" && !typedAnchorName.trim()) {
      setSubmitError(
        "Enter the missing relative's name, or choose 'Save Unlinked'."
      );
      return;
    }

    const maxY = new Date().getFullYear() + 1;
    if (anchorMode === "typed" && typedAnchorBirthYear.trim()) {
      const ay = Number(typedAnchorBirthYear);
      if (!Number.isInteger(ay) || ay < 1000 || ay > maxY) {
        setSubmitError(`Anchor birth year must be between 1000 and ${maxY}.`);
        return;
      }
    }

    setSubmitting(true);
    try {
      const cleanRelatives = relatives.map((r) => ({
        tempId: r.tempId,
        displayName: r.displayName.trim(),
        isUnknownName: r.displayName.trim().length === 0,
        relationToSelf: r.relationToSelf,
        birthYear: parseOptionalYear(r.birthYear, r.birthDate),
        birthDate: r.birthDate.trim() || null,
        gender: r.gender,
        bio: r.bio.trim() || null,
        photoUrl: r.photoUrl,
        isLiving: r.isLiving,
      }));

      const payload = {
        self: {
          displayName: displayName.trim(),
          isUnknownName: displayName.trim().length === 0,
          birthYear: parseOptionalYear(birthYear, birthDate),
          birthDate: birthDate.trim() || null,
          gender,
          bio: bio.trim() || null,
          photoUrl,
          isLiving,
        },
        immediateRelatives: cleanRelatives,
        anchor: {
          mode:
            anchorMode === "search"
              ? "existing"
              : anchorMode === "typed"
                ? "bridge"
                : "unlinked",
          subjectTempId,
          relation: anchorRelation,
          existingPersonId:
            anchorMode === "search" && selectedAnchor
              ? selectedAnchor.id
              : null,
          sharedParentId:
            anchorMode === "search" &&
            anchorRelation === "sibling_of_anchor" &&
            sharedParentId
              ? sharedParentId
              : null,
          anchorName:
            anchorMode === "typed" ? typedAnchorName.trim() || null : null,
          anchorBirthYear:
            anchorMode === "typed" && typedAnchorBirthYear.trim()
              ? Number(typedAnchorBirthYear)
              : null,
        },
      };

      const res = await fetch(`/api/trees/${token}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not save submission.");
      setResult({ status: data.status, message: data.message });
      fetch(`/api/trees/${token}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((bundle) => {
          if (bundle?.graph?.persons) {
            setRootId(bundle.graph.rootPersonId ?? null);
            setPersonsList(bundle.graph.persons);
            setUnionsList(bundle.graph.unions ?? []);
          }
        })
        .catch(() => {});
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Submission failed.");
    } finally {
      setSubmitting(false);
    }
  }

  if (result) {
    return (
      <div className="mx-auto max-w-lg rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-lg sm:p-8">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
          <CheckCircle2 className="h-8 w-8" />
        </div>
        <h2 className="mt-4 text-xl font-bold text-slate-900">
          Added to {treeTitle}!
        </h2>
        <p className="mt-2 rounded-2xl bg-slate-50 p-4 text-sm text-slate-700">
          {result.message}
        </p>
        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
          <Link
            href={`/t/${token}`}
            className="inline-flex flex-1 items-center justify-center rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-800"
          >
            Open Interactive Tree
          </Link>
          <button
            type="button"
            onClick={() => {
              setResult(null);
              setStep(1);
              setDisplayName("");
              setBirthYear("");
              setBirthDate("");
              setBio("");
              setIsLiving(true);
              setPhotoUrl(null);
              setRelatives([]);
              setSelectedAnchor(null);
              setSharedParentId("");
              setTypedAnchorName("");
              setTypedAnchorBirthYear("");
            }}
            className="inline-flex items-center justify-center rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Add Another Person
          </button>
        </div>
      </div>
    );
  }

  const subjectOptions = [
    {
      tempId: "self",
      label: displayName.trim() || "Unnamed Person (Step 1)",
    },
    ...relatives.map((r) => ({
      tempId: r.tempId,
      label: `${r.displayName.trim() || "Unnamed"} (${r.relationToSelf})`,
    })),
  ];

  return (
    <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-5 shadow-lg sm:p-8">
      {/* Progress indicator */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-4">
        {[1, 2, 3].map((n) => (
          <div key={n} className="flex flex-1 items-center gap-2">
            <div
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                step === n
                  ? "bg-teal-700 text-white"
                  : step > n
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-100 text-slate-400"
              }`}
            >
              {n}
            </div>
            <span
              className={`hidden text-xs font-semibold sm:inline ${
                step >= n ? "text-slate-800" : "text-slate-400"
              }`}
            >
              {n === 1 ? "Person Info" : n === 2 ? "Immediate Family" : "Connection"}
            </span>
          </div>
        ))}
      </div>

      {step === 1 && (
        <div className="mt-5 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Step 1: Add Yourself or a Relative
            </h2>
            <p className="text-xs text-slate-500">
              All fields below are completely optional — leave the name blank to create an unnamed node that automatically shows its family relationship (e.g. &ldquo;Son of Rajesh&rdquo;).
            </p>
          </div>

          {/* Avatar upload */}
          <div className="flex items-center gap-4">
              {photoUrl ? (
                <Image
                  src={photoUrl}
                  alt="Preview"
                  width={64}
                  height={64}
                  unoptimized
                  className="h-16 w-16 rounded-full object-cover ring-2 ring-teal-500/30"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                  <Camera className="h-6 w-6" />
                </div>
              )}
              <div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                  <Camera className="h-4 w-4" />
                  {uploadingPhoto ? "Stripping GPS & uploading..." : "Upload Photo"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleSelfPhotoUpload(file);
                    }}
                  />
                </label>
                <p className="mt-1 text-[11px] text-slate-500">
                  JPG/PNG/WebP up to 4 MB. GPS metadata is removed automatically.
                </p>
              </div>
            </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Full Name (optional)
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Leave blank to label automatically by relation"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Birth Date (optional)
              </label>
              <input
                type="date"
                value={birthDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setBirthDate(val);
                  if (val && /^\d{4}/.test(val)) {
                    setBirthYear(val.slice(0, 4));
                  }
                }}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Birth Year
              </label>
              <input
                type="number"
                min={1000}
                max={new Date().getFullYear() + 1}
                value={birthYear}
                onChange={(e) => setBirthYear(e.target.value)}
                placeholder="e.g. 1998"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Gender
              </label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as GenderOption)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-600"
              >
                <option value="unspecified">Prefer not to say</option>
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="nonbinary">Non-binary</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">
                Short Note / City (optional)
              </label>
              <input
                type="text"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="e.g. Lives in Chicago, loves baking"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
              />
            </div>
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={!isLiving}
                onChange={(e) => setIsLiving(!e.target.checked)}
                className="h-4 w-4 rounded accent-teal-700"
              />
              In loving memory
            </label>
          </div>

          {step1Error && (
            <p className="rounded-xl bg-rose-50 p-3 text-xs font-medium text-rose-700">
              {step1Error}
            </p>
          )}

          <div className="pt-2">
            <button
              type="button"
              onClick={validateStep1AndAdvance}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-800"
            >
              Next: Immediate Family
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="mt-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Step 2: Immediate Family
              </h2>
              <p className="text-xs text-slate-500">
                Optional: add {displayName.trim() || "this person"}&apos;s parents, spouse, siblings, or kids (even as empty placeholders).
              </p>
            </div>
            <button
              type="button"
              onClick={addRelativeRow}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Person
            </button>
          </div>

          {relatives.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
              <Users className="mx-auto h-6 w-6 text-slate-400" />
              <p className="mt-2">
                No extra immediate family members added yet. Tap &ldquo;Add Person&rdquo; or continue to Step 3.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {relatives.map((rel, idx) => (
                <div
                  key={rel.tempId}
                  className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700">
                      Immediate Relative #{idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setRelatives((prev) =>
                          prev.filter((x) => x.tempId !== rel.tempId)
                        )
                      }
                      className="text-slate-400 hover:text-rose-600"
                      aria-label="Remove relative"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {rel.photoUrl ? (
                      <Image
                        src={rel.photoUrl}
                        alt={rel.displayName || "Relative"}
                        width={48}
                        height={48}
                        unoptimized
                        className="h-12 w-12 rounded-full object-cover ring-2 ring-teal-500/30"
                      />
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-slate-400 ring-1 ring-slate-200">
                        <Camera className="h-5 w-5" />
                      </div>
                    )}
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                      <Camera className="h-3.5 w-3.5" />
                      {rel.uploadingPhoto
                        ? "Uploading..."
                        : rel.photoUrl
                          ? "Change Photo"
                          : "Upload Photo"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleRelativePhotoUpload(rel.tempId, file);
                        }}
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <input
                      type="text"
                      value={rel.displayName}
                      onChange={(e) =>
                        setRelatives((prev) =>
                          prev.map((x) =>
                            x.tempId === rel.tempId
                              ? { ...x, displayName: e.target.value }
                              : x
                          )
                        )
                      }
                      placeholder="Full name (optional — leave blank for auto label)"
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-teal-600 sm:col-span-2"
                    />
                    <select
                      value={rel.relationToSelf}
                      onChange={(e) =>
                        setRelatives((prev) =>
                          prev.map((x) =>
                            x.tempId === rel.tempId
                              ? {
                                  ...x,
                                  relationToSelf: e.target
                                    .value as RelativeDraft["relationToSelf"],
                                }
                              : x
                          )
                        )
                      }
                      className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs outline-none focus:border-teal-600"
                    >
                      <option value="parent">
                        Parent of {displayName.trim() || "Step 1"}
                      </option>
                      <option value="spouse">
                        Spouse of {displayName.trim() || "Step 1"}
                      </option>
                      <option value="sibling">
                        Sibling of {displayName.trim() || "Step 1"}
                      </option>
                      <option value="child">
                        Child of {displayName.trim() || "Step 1"}
                      </option>
                    </select>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500">
                        Birth Date
                      </label>
                      <input
                        type="date"
                        value={rel.birthDate}
                        onChange={(e) => {
                          const val = e.target.value;
                          setRelatives((prev) =>
                            prev.map((x) =>
                              x.tempId === rel.tempId
                                ? {
                                    ...x,
                                    birthDate: val,
                                    birthYear:
                                      val && /^\d{4}/.test(val)
                                        ? val.slice(0, 4)
                                        : x.birthYear,
                                  }
                                : x
                            )
                          );
                        }}
                        className="mt-0.5 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500">
                        Birth Year
                      </label>
                      <input
                        type="number"
                        min={1000}
                        max={new Date().getFullYear() + 1}
                        value={rel.birthYear}
                        onChange={(e) =>
                          setRelatives((prev) =>
                            prev.map((x) =>
                              x.tempId === rel.tempId
                                ? { ...x, birthYear: e.target.value }
                                : x
                            )
                          )
                        }
                        placeholder="e.g. 1972"
                        className="mt-0.5 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500">
                        Gender
                      </label>
                      <select
                        value={rel.gender}
                        onChange={(e) =>
                          setRelatives((prev) =>
                            prev.map((x) =>
                              x.tempId === rel.tempId
                                ? { ...x, gender: e.target.value as GenderOption }
                                : x
                            )
                          )
                        }
                        className="mt-0.5 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
                      >
                        <option value="unspecified">Unspecified</option>
                        <option value="female">Female</option>
                        <option value="male">Male</option>
                        <option value="nonbinary">Non-binary</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:items-center">
                    <input
                      type="text"
                      value={rel.bio}
                      onChange={(e) =>
                        setRelatives((prev) =>
                          prev.map((x) =>
                            x.tempId === rel.tempId ? { ...x, bio: e.target.value } : x
                          )
                        )
                      }
                      placeholder="Short note / city (optional)"
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-teal-600 sm:col-span-2"
                    />
                    <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={!rel.isLiving}
                        onChange={(e) =>
                          setRelatives((prev) =>
                            prev.map((x) =>
                              x.tempId === rel.tempId
                                ? { ...x, isLiving: !e.target.checked }
                                : x
                            )
                          )
                        }
                        className="h-3.5 w-3.5 rounded accent-teal-700"
                      />
                      In loving memory
                    </label>
                  </div>
                </div>
              ))}
            </div>
          )}

          {step2Error && (
            <p className="rounded-xl bg-rose-50 p-3 text-xs font-medium text-rose-700">
              {step2Error}
            </p>
          )}

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
            <button
              type="button"
              onClick={validateStep2AndAdvance}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-800"
            >
              Next: Connect to Family
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="mt-5 space-y-4">
          <div>
            <h2 className="flex items-center gap-1.5 text-lg font-bold text-slate-900">
              <Sparkles className="h-5 w-5 text-teal-700" />
              Step 3: How Do They Connect?
            </h2>
            <p className="text-xs text-slate-500">
              Link directly to an existing relative, name a missing bridge relative, or save unlinked if the in-between people (like a parent) aren&apos;t added yet.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 text-[11px] font-semibold sm:text-xs">
            <button
              type="button"
              onClick={() => setAnchorMode("search")}
              className={`rounded-lg px-2 py-2 transition ${
                anchorMode === "search"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500"
              }`}
            >
              Connect Now
            </button>
            <button
              type="button"
              onClick={() => setAnchorMode("typed")}
              className={`rounded-lg px-2 py-2 transition ${
                anchorMode === "typed"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500"
              }`}
            >
              Name Bridge
            </button>
            <button
              type="button"
              onClick={() => setAnchorMode("unlinked")}
              className={`rounded-lg px-2 py-2 transition ${
                anchorMode === "unlinked"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500"
              }`}
            >
              Save Unlinked
            </button>
          </div>

          {anchorMode !== "unlinked" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Who is connecting?
                </label>
                <select
                  value={subjectTempId}
                  onChange={(e) => setSubjectTempId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium outline-none focus:border-teal-600"
                >
                  {subjectOptions.map((opt) => (
                    <option key={opt.tempId} value={opt.tempId}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Exact 1-step relation
                </label>
                <select
                  value={anchorRelation}
                  onChange={(e) =>
                    setAnchorRelation(e.target.value as AnchorRelationType)
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium outline-none focus:border-teal-600"
                >
                  <option value="child_of_anchor">Child of</option>
                  <option value="parent_of_anchor">Parent of</option>
                  <option value="sibling_of_anchor">Sibling of</option>
                  <option value="spouse_of_anchor">Spouse / Partner of</option>
                </select>
              </div>
            </div>
          )}

          {anchorMode === "search" && (
            <div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={anchorQuery}
                  onChange={(e) => setAnchorQuery(e.target.value)}
                  placeholder="Search existing tree members..."
                  className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-teal-600"
                />
              </div>
              <div className="mt-2 max-h-56 space-y-1.5 overflow-y-auto">
                {filteredAnchors.map((person) => {
                  const selected = selectedAnchor?.id === person.id;
                  const title = resolveDisplayTitle(currentGraph, person);
                  const blank = isUnnamedNode(person);
                  const ctx = describePersonContext(
                    currentGraph,
                    person,
                    rootId,
                    lineageBuckets
                  );
                  const isDup =
                    !blank &&
                    duplicateNames.has(normalizeName(person.displayName));
                  return (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => {
                        setSelectedAnchor(person);
                        setSharedParentId("");
                      }}
                      className={`flex w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-left text-xs transition ${
                        selected
                          ? "border-teal-600 bg-teal-50 text-teal-950"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        {person.photoUrl ? (
                          <Image
                            src={person.photoUrl}
                            alt={title}
                            width={32}
                            height={32}
                            unoptimized
                            className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-slate-200"
                          />
                        ) : (
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-700 text-[10px] font-bold text-white">
                            {blank ? "?" : title.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-semibold">
                              {title}
                            </span>
                            {isDup && (
                              <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.2 text-[9px] font-semibold text-amber-800">
                                Same name
                              </span>
                            )}
                          </div>
                          {!blank && ctx.fullContext && (
                            <p className="truncate text-[11px] text-slate-500">
                              {ctx.fullContext}
                            </p>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {anchorRelation === "sibling_of_anchor" &&
                selectedAnchor &&
                selectedAnchorParents.length >= 2 && (
                  <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                    <label className="block text-xs font-semibold text-slate-800">
                      Which parents do they share?
                    </label>
                    <select
                      value={sharedParentId}
                      onChange={(e) => setSharedParentId(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
                    >
                      <option value="">
                        Same parents ({selectedAnchorParents.map((p) => p.displayName).join(" & ")}) — Full Sibling
                      </option>
                      {selectedAnchorParents.map((parent) => (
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
            </div>
          )}

          {anchorMode === "typed" && (
            <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/50 p-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Missing Bridge Relative&apos;s Name (e.g. Dad or Grandpa Hassan)
                </label>
                <input
                  type="text"
                  value={typedAnchorName}
                  onChange={(e) => setTypedAnchorName(e.target.value)}
                  placeholder="Name of the missing parent, uncle, or grandparent..."
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Approximate Birth Year (optional)
                </label>
                <input
                  type="number"
                  min={1000}
                  max={new Date().getFullYear() + 1}
                  value={typedAnchorBirthYear}
                  onChange={(e) => setTypedAnchorBirthYear(e.target.value)}
                  placeholder="e.g. 1970"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600"
                />
              </div>

              {typedBridgeMatches.length > 0 && (
                <div className="rounded-xl border border-teal-200 bg-white p-3">
                  <p className="text-[11px] font-semibold text-teal-900">
                    Already on the tree ({typedBridgeMatches.length} similar{" "}
                    {typedBridgeMatches.length === 1 ? "person" : "people"}):
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Pick one below if you mean this exact person, or continue to add a distinct relative.
                  </p>
                  <div className="mt-2 space-y-1.5">
                    {typedBridgeMatches.map((m) => {
                      const ctx = describePersonContext(
                        currentGraph,
                        m,
                        rootId,
                        lineageBuckets
                      );
                      return (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900">
                              {m.displayName}
                            </p>
                            {ctx.fullContext && (
                              <p className="truncate text-[10px] text-slate-500">
                                {ctx.fullContext}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedAnchor(m);
                              setAnchorMode("search");
                              setAnchorQuery(m.displayName);
                            }}
                            className="shrink-0 rounded-lg bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800"
                          >
                            Use This
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {anchorMode === "unlinked" && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs leading-relaxed text-amber-950">
              <div className="flex items-center gap-2 font-bold">
                <Clock className="h-4 w-4 text-amber-700" />
                Save on the Side (Waiting for In-Betweens)
              </div>
              <p className="mt-1.5">
                Perfect when adding someone like a grandparent or distant cousin before their children/parents are in the tree.{" "}
                <strong>{displayName.trim() || "This person"}</strong> (and anyone added in Step 2) will stay safely in the{" "}
                <strong>Waiting to Connect</strong> tray without forcing a wrong direct link, until the in-between family members are added.
              </p>
            </div>
          )}

          {submitError && (
            <p className="rounded-xl bg-rose-50 p-3 text-xs font-medium text-rose-700">
              {submitError}
            </p>
          )}

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmit}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {submitting
                ? "Saving..."
                : anchorMode === "unlinked"
                  ? "Save to Waiting Tray"
                  : "Submit & Map Branch"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
