"use client";

import { useState } from "react";
import Image from "next/image";
import {
  ArrowRight,
  Camera,
  Edit3,
  Eraser,
  Link2,
  Lock,
  Plus,
  Sparkles,
  Trash2,
  Unlink,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { previewDeleteImpact } from "@/lib/graph/components";
import { computeKinship, computeLineageBuckets } from "@/lib/graph/kinship";
import { translateKinship, type KinshipLanguage } from "@/lib/graph/kinship-i18n";
import {
  describePersonContext,
  formatPersonOptionLabel,
  getDuplicateNameSet,
  isUnnamedNode,
  resolveDisplayTitle,
} from "@/lib/graph/labels";
import { normalizeName } from "@/lib/graph/matcher";
import { withMediaToken } from "@/lib/security/media-url";
import type {
  AnchorRelationType,
  GenderOption,
  GraphState,
  InviteRole,
  PersonNode,
  UnionType,
} from "@/lib/graph/types";

interface PersonDrawerProps {
  token?: string;
  person: PersonNode | null;
  graph: GraphState;
  mediaToken?: string;
  role: InviteRole;
  meId: string | null;
  kinshipLang?: KinshipLanguage;
  onChangeKinshipLang?: (lang: KinshipLanguage) => void;
  onSetAsMe: (personId: string) => void;
  onSetAsRoot?: (personId: string) => Promise<void>;
  onSelectPerson: (personId: string) => void;
  onClose: () => void;
  onQuickAdd?: (
    person: PersonNode,
    relation: AnchorRelationType
  ) => Promise<{ personId: string; displayName: string } | void> | void;
  onUpdatePerson?: (payload: {
    personId: string;
    displayName: string;
    birthYear: number | null;
    birthDate: string | null;
    deathYear?: number | null;
    deathDate?: string | null;
    gender: GenderOption;
    bio: string | null;
    photoUrl?: string | null;
    isLiving: boolean;
    isLocked?: boolean;
  }) => Promise<void>;
  onLinkPerson?: (
    subjectId: string,
    anchorId: string,
    relation: AnchorRelationType,
    options?: { sharedParentId?: string | null; targetUnionId?: string | null }
  ) => Promise<void>;
  onUnlinkPerson?: (
    subjectId: string,
    otherId: string,
    kind: "parent" | "partner" | "child"
  ) => Promise<void>;
  onReassignChildUnion?: (
    childPersonId: string,
    parentPersonId: string,
    targetUnionId: string
  ) => Promise<void>;
  onUpdateUnion?: (payload: {
    unionId: string;
    unionType: UnionType;
    startYear: number | null;
    endYear: number | null;
  }) => Promise<void>;
  onClearPerson?: (personId: string) => Promise<void>;
  onDeletePerson?: (
    personId: string,
    mode: "single" | "cascade"
  ) => Promise<void>;
}

export function PersonDrawer({
  token,
  person,
  graph,
  mediaToken,
  role,
  meId,
  kinshipLang = "en",
  onChangeKinshipLang,
  onSetAsMe,
  onSetAsRoot,
  onSelectPerson,
  onClose,
  onQuickAdd,
  onUpdatePerson,
  onLinkPerson,
  onUnlinkPerson,
  onReassignChildUnion,
  onUpdateUnion,
  onClearPerson,
  onDeletePerson,
}: PersonDrawerProps) {
  const [linkTargetId, setLinkTargetId] = useState("");
  const [linkRelation, setLinkRelation] =
    useState<AnchorRelationType>("child_of_anchor");
  const [linkSharedParentId, setLinkSharedParentId] = useState("");
  const [linkTargetUnionId, setLinkTargetUnionId] = useState("");
  const [linking, setLinking] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [relBusy, setRelBusy] = useState(false);
  const [relError, setRelError] = useState<string | null>(null);
  const [editingUnionId, setEditingUnionId] = useState<string | null>(null);
  const [unionDraftType, setUnionDraftType] = useState<UnionType>("marriage");
  const [unionDraftStart, setUnionDraftStart] = useState("");
  const [unionDraftEnd, setUnionDraftEnd] = useState("");

  const [deletePanel, setDeletePanel] = useState<"closed" | "menu" | "clear" | "delete">("closed");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [editing, setEditing] = useState(() =>
    Boolean(
      person &&
        isUnnamedNode(person) &&
        (role === "admin" || role === "contributor")
    )
  );
  const [addingRelation, setAddingRelation] = useState<AnchorRelationType | null>(null);
  const [quickAddError, setQuickAddError] = useState<string | null>(null);
  const [lastQuickAdded, setLastQuickAdded] = useState<{
    personId: string;
    displayName: string;
  } | null>(null);
  const [editName, setEditName] = useState(
    person && isUnnamedNode(person) ? "" : person?.displayName ?? ""
  );
  const [editBirthDate, setEditBirthDate] = useState(person?.birthDate ?? "");
  const [editBirthYear, setEditBirthYear] = useState(
    person?.birthYear ? String(person.birthYear) : ""
  );
  const [editDeathDate, setEditDeathDate] = useState(person?.deathDate ?? "");
  const [editDeathYear, setEditDeathYear] = useState(
    person?.deathYear ? String(person.deathYear) : ""
  );
  const [editGender, setEditGender] = useState<GenderOption>(
    person?.gender ?? "unspecified"
  );
  const [editBio, setEditBio] = useState(person?.bio ?? "");
  const [editPhotoUrl, setEditPhotoUrl] = useState<string | null>(
    person?.photoUrl ?? null
  );
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [editIsLiving, setEditIsLiving] = useState(person?.isLiving ?? true);
  const [editIsLocked, setEditIsLocked] = useState(Boolean(person?.isLocked));
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  if (!person) return null;

  const personMap = new Map(graph.persons.map((p) => [p.id, p]));
  const kinship = meId ? computeKinship(graph, meId, person.id) : null;
  const duplicateNames = getDuplicateNameSet(graph.persons);
  const focalAnchor = meId ?? graph.rootPersonId;
  const lineageBuckets = focalAnchor
    ? computeLineageBuckets(graph, focalAnchor)
    : undefined;
  const personContext = describePersonContext(
    graph,
    person,
    meId,
    lineageBuckets
  );
  const personTitle = resolveDisplayTitle(graph, person, kinshipLang);
  const blankNode = isUnnamedNode(person);

  const parents: PersonNode[] = [];
  const partners: PersonNode[] = [];
  const children: PersonNode[] = [];

  for (const u of graph.unions) {
    if (u.childIds.includes(person.id)) {
      for (const pid of u.partnerIds) {
        const p = personMap.get(pid);
        if (p && !parents.some((x) => x.id === p.id)) parents.push(p);
      }
    }
    if (u.partnerIds.includes(person.id)) {
      for (const pid of u.partnerIds) {
        if (pid === person.id) continue;
        const p = personMap.get(pid);
        if (p && !partners.some((x) => x.id === p.id)) partners.push(p);
      }
      for (const cid of u.childIds) {
        const c = personMap.get(cid);
        if (c && !children.some((x) => x.id === c.id)) children.push(c);
      }
    }
  }

  const deleteImpact =
    role === "admin" && onDeletePerson && graph.persons.length > 1
      ? previewDeleteImpact(graph, person.id)
      : { orphanedPersonIds: [], orphanedNames: [] };

  async function runClearNode() {
    if (!person || !onClearPerson) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await onClearPerson(person.id);
      setEditName("");
      setEditBirthDate("");
      setEditBirthYear("");
      setEditDeathDate("");
      setEditDeathYear("");
      setEditGender("unspecified");
      setEditBio("");
      setEditPhotoUrl(null);
      setEditIsLiving(true);
      setEditing(false);
      setDeletePanel("closed");
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Clear failed.");
    } finally {
      setDeleting(false);
    }
  }

  async function runDeleteNode(mode: "single" | "cascade") {
    if (!person || !onDeletePerson) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDeletePerson(person.id, mode);
      setDeletePanel("closed");
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setDeleting(false);
    }
  }
  const canEditThisNode =
    role === "admin" ||
    (role === "contributor" &&
      !person.isLocked &&
      (Boolean(person.isPlaceholder) || blankNode));

  // Candidate shared parents / unions for Admin Connect
  const linkTargetParentOptions: PersonNode[] = [];
  if (linkTargetId && linkRelation === "sibling_of_anchor") {
    for (const u of graph.unions) {
      if (!u.childIds.includes(linkTargetId)) continue;
      for (const pid of u.partnerIds) {
        const p = personMap.get(pid);
        if (p && !linkTargetParentOptions.some((x) => x.id === p.id)) {
          linkTargetParentOptions.push(p);
        }
      }
    }
  }
  const linkTargetUnionOptions =
    linkTargetId && linkRelation === "child_of_anchor"
      ? graph.unions.filter((u) => u.partnerIds.includes(linkTargetId))
      : [];

  // Existing parent unions for post-add half-sibling / union reassignment
  const currentChildUnion = graph.unions.find((u) => u.childIds.includes(person.id));
  const candidateParentUnions = currentChildUnion
    ? currentChildUnion.partnerIds.flatMap((pid) => {
        const parent = personMap.get(pid);
        const parentLabel = parent ? resolveDisplayTitle(graph, parent, kinshipLang) : "Parent";
        const unionsForParent = graph.unions
          .filter((u) => u.partnerIds.includes(pid))
          .map((u) => {
            const coParents = u.partnerIds
              .filter((id) => id !== pid)
              .map((id) => personMap.get(id))
              .filter((p): p is PersonNode => Boolean(p))
              .map((p) => resolveDisplayTitle(graph, p, kinshipLang));
            return {
              parentId: pid,
              unionId: u.id,
              label:
                coParents.length > 0
                  ? `${parentLabel} & ${coParents.join(", ")}`
                  : `${parentLabel} (solo)`,
              isCurrent: u.id === currentChildUnion.id,
            };
          });
        return [
          ...unionsForParent,
          {
            parentId: pid,
            unionId: "new_solo",
            label: `${parentLabel} (new solo / different partner)`,
            isCurrent: false,
          },
        ];
      })
    : [];

  async function handleAdminBridge() {
    if (!person || !linkTargetId || !onLinkPerson) return;
    setLinking(true);
    setLinkError(null);
    try {
      await onLinkPerson(person.id, linkTargetId, linkRelation, {
        sharedParentId: linkSharedParentId || null,
        targetUnionId: linkTargetUnionId || null,
      });
      setLinkTargetId("");
      setLinkSharedParentId("");
      setLinkTargetUnionId("");
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : "Could not link.");
    } finally {
      setLinking(false);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!person || !onUpdatePerson) return;
    const yr = editBirthYear.trim()
      ? Number(editBirthYear.trim())
      : editBirthDate && /^\d{4}/.test(editBirthDate)
        ? Number(editBirthDate.slice(0, 4))
        : null;
    const dyr = editIsLiving
      ? null
      : editDeathYear.trim()
        ? Number(editDeathYear.trim())
        : editDeathDate && /^\d{4}/.test(editDeathDate)
          ? Number(editDeathDate.slice(0, 4))
          : null;

    setSavingEdit(true);
    setEditError(null);
    try {
      await onUpdatePerson({
        personId: person.id,
        displayName: editName.trim(),
        birthYear: yr,
        birthDate: editBirthDate.trim() || null,
        deathYear: dyr,
        deathDate: editIsLiving ? null : editDeathDate.trim() || null,
        gender: editGender,
        bio: editBio.trim() || null,
        photoUrl: editPhotoUrl,
        isLiving: editIsLiving,
        isLocked: role === "admin" ? editIsLocked : undefined,
      });
      setEditing(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function runQuickAdd(relation: AnchorRelationType) {
    if (!person || !onQuickAdd || addingRelation) return;
    setAddingRelation(relation);
    setQuickAddError(null);
    try {
      const created = await onQuickAdd(person, relation);
      if (created && created.personId) {
        setLastQuickAdded(created);
      }
    } catch (err) {
      setQuickAddError(
        err instanceof Error ? err.message : "Could not add blank node."
      );
    } finally {
      setAddingRelation(null);
    }
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 max-h-[82vh] overflow-y-auto rounded-t-3xl border-t border-slate-200 bg-white p-5 shadow-2xl md:inset-auto md:top-24 md:bottom-4 md:right-4 md:w-96 md:max-h-[calc(100vh-7rem)] md:rounded-2xl md:border">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          {person.photoUrl ? (
            <Image
              src={withMediaToken(person.photoUrl, mediaToken) ?? person.photoUrl}
              alt={personTitle}
              width={56}
              height={56}
              unoptimized
              className="h-14 w-14 rounded-full object-cover ring-2 ring-teal-500/30"
            />
          ) : (
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-teal-700 text-lg font-bold text-white">
              {blankNode ? "?" : personTitle.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {personTitle}
            </h2>
            {!blankNode && personContext.relationText && (
              <p className="text-xs font-medium text-teal-800">
                {personContext.relationText}
                {personContext.lineageSideLabel
                  ? ` · ${personContext.lineageSideLabel}`
                  : ""}
              </p>
            )}
            <p className="text-xs text-slate-500">
              {person.birthDate
                ? `Born ${person.birthDate}`
                : person.birthYear
                  ? `Born ${person.birthYear}`
                  : "Birth year not listed"}
              {!person.isLiving
                ? person.deathDate
                  ? ` · Died ${person.deathDate}`
                  : person.deathYear
                    ? ` · Died ${person.deathYear}`
                    : " · In loving memory"
                : ""}
            </p>
            {(person.isLocked || person.lastEditedByRole === "contributor") && (
              <div className="mt-1 flex flex-wrap gap-1">
                {person.isLocked && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                    <Lock className="h-2.5 w-2.5" />
                    Locked by admin
                  </span>
                )}
                {person.lastEditedByRole === "contributor" && (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-amber-200/80">
                    Edited by family contributor
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          aria-label="Close person details"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Primary Action Pills */}
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onSetAsMe(person.id)}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
            meId === person.id
              ? "bg-teal-700 text-white"
              : "bg-teal-50 text-teal-800 hover:bg-teal-100"
          }`}
        >
          <UserCheck className="h-4 w-4" />
          {meId === person.id ? "Viewing as Me" : "Set as Me"}
        </button>

        {canEditThisNode && onUpdatePerson && (
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Edit3 className="h-3.5 w-3.5" />
            {blankNode ? "Fill Name" : "Edit Info"}
          </button>
        )}
        {role === "admin" && onSetAsRoot && graph.rootPersonId !== person.id && (
          <button
            type="button"
            onClick={() => void onSetAsRoot(person.id)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Set as Root
          </button>
        )}
      </div>

      {/* Inline Profile / Empty Leaf Editor */}
      {editing && onUpdatePerson && (
        <form
          onSubmit={handleSaveEdit}
          className="mt-3 space-y-2.5 rounded-2xl border border-teal-200 bg-teal-50/40 p-3.5"
        >
          <input
            type="text"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            placeholder="Full name (optional — leave blank for auto label)"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium outline-none focus:border-teal-600"
          />
          <div className="grid grid-cols-3 gap-1.5">
            <input
              type="date"
              value={editBirthDate}
              onChange={(e) => {
                setEditBirthDate(e.target.value);
                if (/^\d{4}/.test(e.target.value)) {
                  setEditBirthYear(e.target.value.slice(0, 4));
                }
              }}
              className="rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[11px]"
            />
            <input
              type="number"
              min={1000}
              max={new Date().getFullYear() + 1}
              value={editBirthYear}
              onChange={(e) => setEditBirthYear(e.target.value)}
              placeholder="Year"
              className="rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs"
            />
            <select
              value={editGender}
              onChange={(e) => setEditGender(e.target.value as GenderOption)}
              className="rounded-xl border border-slate-200 bg-white px-1.5 py-1.5 text-xs"
            >
              <option value="unspecified">Unspecified</option>
              <option value="female">Female</option>
              <option value="male">Male</option>
              <option value="nonbinary">Non-binary</option>
            </select>
          </div>
          <input
            type="text"
            value={editBio}
            onChange={(e) => setEditBio(e.target.value)}
            placeholder="Short note / city"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
          />
          {token && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/80 bg-white/80 p-2">
              {editPhotoUrl ? (
                <Image
                  src={withMediaToken(editPhotoUrl, mediaToken) ?? editPhotoUrl}
                  alt="Avatar preview"
                  width={36}
                  height={36}
                  unoptimized
                  className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-teal-500/30"
                />
              ) : (
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                  <Camera className="h-4 w-4" />
                </div>
              )}
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100">
                <Camera className="h-3.5 w-3.5" />
                {uploadingPhoto
                  ? "Uploading..."
                  : editPhotoUrl
                    ? "Replace Photo"
                    : "Upload Photo"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  disabled={uploadingPhoto}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setUploadingPhoto(true);
                    setEditError(null);
                    try {
                      const fd = new FormData();
                      fd.append("token", token);
                      fd.append("file", file);
                      const res = await fetch("/api/uploads/photo", {
                        method: "POST",
                        body: fd,
                      });
                      const data = await res.json().catch(() => ({}));
                      if (!res.ok || typeof data.photoUrl !== "string") {
                        throw new Error(data.error ?? "Photo upload failed.");
                      }
                      setEditPhotoUrl(data.photoUrl);
                    } catch (err) {
                      setEditError(
                        err instanceof Error ? err.message : "Photo upload failed."
                      );
                    } finally {
                      setUploadingPhoto(false);
                      e.target.value = "";
                    }
                  }}
                />
              </label>
              {editPhotoUrl && (
                <button
                  type="button"
                  onClick={() => setEditPhotoUrl(null)}
                  className="rounded-lg border border-rose-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                >
                  Remove
                </button>
              )}
            </div>
          )}
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={!editIsLiving}
              onChange={(e) => setEditIsLiving(!e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-teal-700"
            />
            In loving memory
          </label>
          {!editIsLiving && (
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="date"
                value={editDeathDate}
                onChange={(e) => {
                  setEditDeathDate(e.target.value);
                  if (/^\d{4}/.test(e.target.value)) {
                    setEditDeathYear(e.target.value.slice(0, 4));
                  }
                }}
                aria-label="Death date"
                className="rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[11px]"
              />
              <input
                type="number"
                min={1000}
                max={new Date().getFullYear() + 1}
                value={editDeathYear}
                onChange={(e) => setEditDeathYear(e.target.value)}
                placeholder="Passing year"
                className="rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs"
              />
            </div>
          )}
          {role === "admin" && (
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={editIsLocked}
                onChange={(e) => setEditIsLocked(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-slate-800"
              />
              Lock node (prevent contributor edits)
            </label>
          )}
          {editError && <p className="text-xs text-rose-600">{editError}</p>}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={savingEdit}
              className="flex-1 rounded-xl bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              {savingEdit ? "Saving..." : "Save Changes"}
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Flow-wise Instant Blank Node Quick Add (Zero Popup) */}
      {role !== "viewer" && onQuickAdd && (
        <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50/80 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Instant Add Node
            </p>
            <span className="text-[10px] font-medium text-slate-400">
              1-click · edit later
            </span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {(
              [
                {
                  relation: "child_of_anchor",
                  label: "Add Child",
                  primary: true,
                },
                {
                  relation: "spouse_of_anchor",
                  label: "Spouse / Partner",
                  primary: true,
                },
                {
                  relation: "parent_of_anchor",
                  label: "Add Parent",
                  primary: false,
                },
                {
                  relation: "sibling_of_anchor",
                  label: "Add Sibling",
                  primary: false,
                },
              ] as const
            ).map((btn) => {
              const busy = addingRelation === btn.relation;
              return (
                <button
                  key={btn.relation}
                  type="button"
                  disabled={addingRelation !== null}
                  onClick={() => void runQuickAdd(btn.relation)}
                  className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-semibold transition disabled:opacity-55 ${
                    btn.primary
                      ? "border-teal-200 bg-white text-teal-800 hover:bg-teal-50"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {busy ? "Adding..." : btn.label}
                </button>
              );
            })}
          </div>
          {quickAddError && (
            <p className="mt-2 text-[11px] font-medium text-rose-600">
              {quickAddError}
            </p>
          )}
          {lastQuickAdded && !quickAddError && (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/90 px-2.5 py-1.5 text-[11px] text-emerald-900">
              <span className="truncate font-medium">
                Added <strong>{lastQuickAdded.displayName}</strong>
              </span>
              <button
                type="button"
                onClick={() => onSelectPerson(lastQuickAdded.personId)}
                className="shrink-0 font-bold text-teal-800 underline hover:text-teal-950"
              >
                Edit now
              </button>
            </div>
          )}
        </div>
      )}

      {/* Kinship Path Finder Box */}
      {meId && (
        <div className="mt-4 rounded-2xl border border-teal-200 bg-teal-50/70 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-teal-900">
              <Sparkles className="h-4 w-4 text-teal-700" />
              Relationship to You
            </div>
            {onChangeKinshipLang && (
              <div className="flex rounded-lg bg-white/90 p-0.5 text-[10px] font-bold ring-1 ring-teal-200">
                {(
                  [
                    { id: "en", label: "EN" },
                    { id: "hi", label: "हिं" },
                    { id: "mr", label: "मरा" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onChangeKinshipLang(item.id)}
                    className={`rounded-md px-1.5 py-0.5 transition ${
                      kinshipLang === item.id
                        ? "bg-teal-700 text-white"
                        : "text-teal-800 hover:bg-teal-50"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {kinship ? (
            <>
              <p className="mt-1.5 text-base font-bold text-teal-950">
                {translateKinship(kinship, kinshipLang)}
              </p>
              {kinshipLang !== "en" && (
                <p className="text-[11px] font-medium text-teal-800">
                  {translateKinship(kinship, "en")}
                </p>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-1 text-xs text-teal-800">
                {kinship.path.map((step, idx) => {
                  const stepPerson = personMap.get(step.personId);
                  const stepTitle = stepPerson
                    ? resolveDisplayTitle(graph, stepPerson, kinshipLang)
                    : step.displayName || "Relative";
                  return (
                    <span
                      key={`${step.personId}-${idx}`}
                      className="inline-flex items-center gap-1"
                    >
                      {idx > 0 && <ArrowRight className="h-3 w-3 text-teal-500" />}
                      <button
                        type="button"
                        onClick={() => onSelectPerson(step.personId)}
                        className="rounded bg-white/80 px-1.5 py-0.5 font-medium hover:bg-white"
                      >
                        {stepTitle}
                      </button>
                    </span>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="mt-1 text-xs text-slate-600">
              Not connected to your branch yet — still waiting for a bridging relative.
            </p>
          )}
        </div>
      )}

      {person.bio && (
        <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
          {person.bio}
        </p>
      )}

      {/* Immediate Family Links */}
      <div className="mt-5 space-y-3">
        {relError && (
          <p className="rounded-xl bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700">
            {relError}
          </p>
        )}
        <RelationGroup
          title="Parents"
          items={parents}
          graph={graph}
          duplicateNames={duplicateNames}
          onSelect={onSelectPerson}
          onUnlink={
            role === "admin" && onUnlinkPerson
              ? async (otherId) => {
                  setRelBusy(true);
                  setRelError(null);
                  try {
                    await onUnlinkPerson(person.id, otherId, "parent");
                  } catch (err) {
                    setRelError(err instanceof Error ? err.message : "Unlink failed.");
                  } finally {
                    setRelBusy(false);
                  }
                }
              : undefined
          }
          busy={relBusy}
        />
        <RelationGroup
          title="Spouse / Partner"
          items={partners}
          graph={graph}
          duplicateNames={duplicateNames}
          onSelect={onSelectPerson}
          onUnlink={
            role === "admin" && onUnlinkPerson
              ? async (otherId) => {
                  setRelBusy(true);
                  setRelError(null);
                  try {
                    await onUnlinkPerson(person.id, otherId, "partner");
                  } catch (err) {
                    setRelError(err instanceof Error ? err.message : "Unlink failed.");
                  } finally {
                    setRelBusy(false);
                  }
                }
              : undefined
          }
          busy={relBusy}
        />
        {role === "admin" && onUpdateUnion && partners.length > 0 && (
          <div className="space-y-1.5">
            {graph.unions
              .filter(
                (u) =>
                  u.partnerIds.includes(person.id) && u.partnerIds.length >= 2
              )
              .map((u) => {
                const partnerNames = u.partnerIds
                  .filter((id) => id !== person.id)
                  .map((id) => personMap.get(id))
                  .filter((p): p is PersonNode => Boolean(p))
                  .map((p) => resolveDisplayTitle(graph, p, kinshipLang))
                  .join(", ");
                const isOpen = editingUnionId === u.id;
                const years =
                  u.startYear || u.endYear
                    ? ` · ${u.startYear ?? "?"}–${u.endYear ?? ""}`
                    : "";
                return (
                  <div
                    key={u.id}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-2.5 py-2 text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-slate-700">
                        Union with {partnerNames}:{" "}
                        <span className="capitalize">{u.unionType}</span>
                        {years}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (isOpen) {
                            setEditingUnionId(null);
                          } else {
                            setEditingUnionId(u.id);
                            setUnionDraftType(u.unionType);
                            setUnionDraftStart(u.startYear ? String(u.startYear) : "");
                            setUnionDraftEnd(u.endYear ? String(u.endYear) : "");
                          }
                        }}
                        className="shrink-0 font-semibold text-teal-800 hover:underline"
                      >
                        {isOpen ? "Close" : "Edit"}
                      </button>
                    </div>
                    {isOpen && (
                      <div className="mt-2 space-y-1.5">
                        <div className="grid grid-cols-3 gap-1.5">
                          <select
                            value={unionDraftType}
                            onChange={(e) =>
                              setUnionDraftType(e.target.value as UnionType)
                            }
                            className="rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-[11px]"
                          >
                            <option value="marriage">Married</option>
                            <option value="partnership">Partnership</option>
                            <option value="divorced">Divorced</option>
                            <option value="separated">Separated</option>
                            <option value="unknown">Unknown</option>
                          </select>
                          <input
                            type="number"
                            value={unionDraftStart}
                            onChange={(e) => setUnionDraftStart(e.target.value)}
                            placeholder="Start yr"
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]"
                          />
                          <input
                            type="number"
                            value={unionDraftEnd}
                            onChange={(e) => setUnionDraftEnd(e.target.value)}
                            placeholder="End yr"
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={relBusy}
                          onClick={async () => {
                            setRelBusy(true);
                            setRelError(null);
                            try {
                              await onUpdateUnion({
                                unionId: u.id,
                                unionType: unionDraftType,
                                startYear: unionDraftStart.trim()
                                  ? Number(unionDraftStart.trim())
                                  : null,
                                endYear: unionDraftEnd.trim()
                                  ? Number(unionDraftEnd.trim())
                                  : null,
                              });
                              setEditingUnionId(null);
                            } catch (err) {
                              setRelError(
                                err instanceof Error
                                  ? err.message
                                  : "Could not save union."
                              );
                            } finally {
                              setRelBusy(false);
                            }
                          }}
                          className="w-full rounded-lg bg-teal-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                        >
                          Save Union Details
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        )}
        <RelationGroup
          title="Children"
          items={children}
          graph={graph}
          duplicateNames={duplicateNames}
          onSelect={onSelectPerson}
          onUnlink={
            role === "admin" && onUnlinkPerson
              ? async (otherId) => {
                  setRelBusy(true);
                  setRelError(null);
                  try {
                    await onUnlinkPerson(person.id, otherId, "child");
                  } catch (err) {
                    setRelError(err instanceof Error ? err.message : "Unlink failed.");
                  } finally {
                    setRelBusy(false);
                  }
                }
              : undefined
          }
          busy={relBusy}
        />

        {role === "admin" &&
          onReassignChildUnion &&
          candidateParentUnions.length > 1 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-[11px]">
              <p className="font-semibold text-slate-700">
                Parent Union / Half-Sibling Placement
              </p>
              <select
                defaultValue=""
                disabled={relBusy}
                onChange={async (e) => {
                  const raw = e.target.value;
                  if (!raw) return;
                  const [parentId, unionId] = raw.split("::");
                  if (!parentId || !unionId) return;
                  setRelBusy(true);
                  setRelError(null);
                  try {
                    await onReassignChildUnion(person.id, parentId, unionId);
                  } catch (err) {
                    setRelError(
                      err instanceof Error ? err.message : "Could not move child."
                    );
                  } finally {
                    setRelBusy(false);
                    e.target.value = "";
                  }
                }}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px]"
              >
                <option value="">Move to a different parent union...</option>
                {candidateParentUnions
                  .filter((opt) => !opt.isCurrent)
                  .map((opt) => (
                    <option
                      key={`${opt.parentId}::${opt.unionId}`}
                      value={`${opt.parentId}::${opt.unionId}`}
                    >
                      {opt.label}
                    </option>
                  ))}
              </select>
            </div>
          )}
      </div>

      {/* Admin manual bridge tool */}
      {role === "admin" && onLinkPerson && (
        <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <Link2 className="h-4 w-4 text-slate-600" />
            Admin: Connect to Another Relative
          </div>
          <div className="mt-2.5 space-y-2">
            <select
              value={linkRelation}
              onChange={(e) => {
                setLinkRelation(e.target.value as AnchorRelationType);
                setLinkSharedParentId("");
                setLinkTargetUnionId("");
              }}
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800"
            >
              <option value="child_of_anchor">
                {personTitle} is Child of...
              </option>
              <option value="parent_of_anchor">
                {personTitle} is Parent of...
              </option>
              <option value="sibling_of_anchor">
                {personTitle} is Sibling of...
              </option>
              <option value="spouse_of_anchor">
                {personTitle} is Spouse/Partner of...
              </option>
            </select>

            <select
              value={linkTargetId}
              onChange={(e) => {
                setLinkTargetId(e.target.value);
                setLinkSharedParentId("");
                setLinkTargetUnionId("");
              }}
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800"
            >
              <option value="">Choose person in tree...</option>
              {graph.persons
                .filter((p) => p.id !== person.id)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {formatPersonOptionLabel(graph, p, meId, lineageBuckets)}
                  </option>
                ))}
            </select>

            {linkRelation === "sibling_of_anchor" &&
              linkTargetParentOptions.length > 1 && (
                <select
                  value={linkSharedParentId}
                  onChange={(e) => setLinkSharedParentId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800"
                >
                  <option value="">Full sibling (share both parents)</option>
                  {linkTargetParentOptions.map((p) => (
                    <option key={p.id} value={p.id}>
                      Half-sibling (share only {resolveDisplayTitle(graph, p, kinshipLang)})
                    </option>
                  ))}
                </select>
              )}

            {linkRelation === "child_of_anchor" &&
              linkTargetUnionOptions.length > 0 && (
                <select
                  value={linkTargetUnionId}
                  onChange={(e) => setLinkTargetUnionId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800"
                >
                  <option value="">Default parent union</option>
                  {linkTargetUnionOptions.map((u) => {
                    const co = u.partnerIds
                      .filter((id) => id !== linkTargetId)
                      .map((id) => personMap.get(id))
                      .filter((p): p is PersonNode => Boolean(p))
                      .map((p) => resolveDisplayTitle(graph, p, kinshipLang));
                    return (
                      <option key={u.id} value={u.id}>
                        {co.length > 0 ? `With ${co.join(", ")}` : "Existing solo union"}
                      </option>
                    );
                  })}
                  <option value="new_solo">New solo / different partner</option>
                </select>
              )}

            {linkError && (
              <p className="text-xs font-medium text-rose-600">{linkError}</p>
            )}

            <button
              type="button"
              disabled={!linkTargetId || linking}
              onClick={handleAdminBridge}
              className="w-full rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
            >
              {linking ? "Connecting..." : "Connect Branch"}
            </button>
          </div>
        </div>
      )}

      {role === "admin" && (onClearPerson || (onDeletePerson && graph.persons.length > 1)) && (
        <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50/50 p-3.5">
          {deletePanel === "closed" && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {onClearPerson && !blankNode && (
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError(null);
                    setDeletePanel("clear");
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-50"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Clear Content
                </button>
              )}
              {onDeletePerson && graph.persons.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError(null);
                    setDeletePanel("delete");
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 ${
                    !onClearPerson || blankNode ? "sm:col-span-2" : ""
                  }`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Node
                </button>
              )}
            </div>
          )}

          {deletePanel === "clear" && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-amber-950">
                Clear all details from {personTitle}?
              </p>
              <p className="text-[11px] text-amber-900">
                Wipes name, birth info, photo, and bio while keeping this node&apos;s connections in the tree (it will display its relation label instead).
              </p>
              {deleteError && <p className="text-xs text-rose-700">{deleteError}</p>}
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={runClearNode}
                  className="flex-1 rounded-xl bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  {deleting ? "Clearing..." : "Yes, Clear Content"}
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeletePanel("closed")}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {deletePanel === "delete" && (
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-rose-900">
                Delete {personTitle}
              </p>
              {deleteImpact.orphanedPersonIds.length > 0 ? (
                <div className="rounded-xl border border-rose-200 bg-white p-2.5 text-[11px] text-slate-700">
                  <p className="font-semibold text-rose-800">
                    Removing this node will disconnect {deleteImpact.orphanedPersonIds.length} dependent{" "}
                    {deleteImpact.orphanedPersonIds.length === 1 ? "relative" : "relatives"}:
                  </p>
                  <p className="mt-1 font-medium text-slate-900">
                    {deleteImpact.orphanedNames.slice(0, 5).join(", ")}
                    {deleteImpact.orphanedNames.length > 5
                      ? ` + ${deleteImpact.orphanedNames.length - 5} more`
                      : ""}
                  </p>
                </div>
              ) : (
                <p className="text-[11px] text-rose-800">
                  Removes this node and automatically cleans up any empty unions or blank leaves left behind.
                </p>
              )}

              {deleteError && <p className="text-xs text-rose-700">{deleteError}</p>}

              <div className="flex flex-col gap-1.5">
                {deleteImpact.orphanedPersonIds.length > 0 && (
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => runDeleteNode("cascade")}
                    className="w-full rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    {deleting
                      ? "Deleting..."
                      : `Delete Node + ${deleteImpact.orphanedPersonIds.length} Dependent ${
                          deleteImpact.orphanedPersonIds.length === 1 ? "Relative" : "Relatives"
                        }`}
                  </button>
                )}
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => runDeleteNode("single")}
                  className={`w-full rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50 ${
                    deleteImpact.orphanedPersonIds.length > 0
                      ? "border border-rose-300 bg-white text-rose-700 hover:bg-rose-50"
                      : "bg-rose-600 text-white hover:bg-rose-700"
                  }`}
                >
                  {deleting
                    ? "Deleting..."
                    : deleteImpact.orphanedPersonIds.length > 0
                      ? `Delete Only ${personTitle} (Keep Others)`
                      : `Yes, Delete ${personTitle}`}
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeletePanel("closed")}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function RelationGroup({
  title,
  items,
  graph,
  duplicateNames,
  onSelect,
  onUnlink,
  busy = false,
}: {
  title: string;
  items: PersonNode[];
  graph: GraphState;
  duplicateNames: Set<string>;
  onSelect: (id: string) => void;
  onUnlink?: (id: string) => Promise<void>;
  busy?: boolean;
}) {
  if (items.length === 0) return null;

  return (
    <div>
      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
        <Users className="h-3.5 w-3.5" />
        {title}
      </h3>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {items.map((item) => {
          const itemTitle = resolveDisplayTitle(graph, item);
          const isDup =
            !isUnnamedNode(item) &&
            duplicateNames.has(normalizeName(item.displayName));
          const hint = isDup
            ? describePersonContext(graph, item).birthText ||
              describePersonContext(graph, item).relationText
            : null;
          return (
            <div
              key={item.id}
              className="inline-flex items-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
            >
              <button
                type="button"
                onClick={() => onSelect(item.id)}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-teal-50 hover:text-teal-900"
              >
                {itemTitle}
                {hint ? ` (${hint})` : ""}
              </button>
              {onUnlink && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onUnlink(item.id)}
                  title={`Unlink ${itemTitle}`}
                  aria-label={`Unlink ${itemTitle}`}
                  className="border-l border-slate-200 px-1.5 py-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                >
                  <Unlink className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
