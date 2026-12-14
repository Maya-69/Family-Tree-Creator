"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import {
  Check,
  Clock,
  GitBranch,
  HelpCircle,
  Layers,
  Link2,
  MapPin,
  Sparkles,
  X,
} from "lucide-react";
import { formatPersonOptionLabel, isUnnamedNode } from "@/lib/graph/labels";
import {
  buildWaitingClusterSummary,
  formatRelationShort,
} from "@/lib/graph/recommendations";
import type {
  AnchorRelationType,
  ComponentCluster,
  GraphState,
  InviteRole,
  PersonNode,
  SubmissionRecord,
} from "@/lib/graph/types";

interface FloatingTrayProps {
  open: boolean;
  clusters: ComponentCluster[];
  activeClusterId: string;
  graph: GraphState;
  submissions?: SubmissionRecord[];
  role?: InviteRole;
  onSelectCluster: (componentId: string) => void;
  onFocusPerson: (personId: string) => void;
  onLinkPerson?: (
    subjectId: string,
    anchorId: string,
    relation: AnchorRelationType
  ) => Promise<void>;
  onMergePerson?: (
    canonicalPersonId: string,
    duplicatePersonId: string
  ) => Promise<void>;
  onClose: () => void;
}

export function FloatingTray({
  open,
  clusters,
  activeClusterId,
  graph,
  submissions = [],
  role = "viewer",
  onSelectCluster,
  onFocusPerson,
  onLinkPerson,
  onMergePerson,
  onClose,
}: FloatingTrayProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [manualOpenId, setManualOpenId] = useState<string | null>(null);
  const [manualSubjectId, setManualSubjectId] = useState<string>("");
  const [manualRelation, setManualRelation] =
    useState<AnchorRelationType>("child_of_anchor");
  const [manualTargetId, setManualTargetId] = useState<string>("");

  const mainCluster = useMemo(
    () => clusters.find((c) => c.isMain) ?? clusters[0],
    [clusters]
  );

  const personMap = useMemo(
    () => new Map(graph.persons.map((p) => [p.id, p])),
    [graph.persons]
  );

  const mainPersons = useMemo(() => {
    if (!mainCluster) return [];
    return mainCluster.personIds
      .map((id) => personMap.get(id))
      .filter((p): p is PersonNode => Boolean(p));
  }, [mainCluster, personMap]);

  const waiting = clusters.filter((c) => !c.isMain);

  const waitingSummaries = useMemo(
    () =>
      waiting.map((cluster) =>
        buildWaitingClusterSummary(graph, cluster, mainCluster, submissions)
      ),
    [waiting, graph, mainCluster, submissions]
  );

  if (!open) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 max-h-[78vh] overflow-y-auto rounded-t-3xl border-t border-slate-200 bg-white p-4 shadow-2xl md:inset-auto md:top-20 md:bottom-4 md:left-4 md:w-[440px] md:max-h-[calc(100vh-6rem)] md:rounded-2xl md:border">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-amber-600" />
          <h2 className="text-sm font-bold text-slate-900">
            Tree Branches & Waiting Tray
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
          aria-label="Close waiting tray"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <p className="mt-1 text-xs text-slate-500">
        Inspect unlinked relatives, their submission hints, internal links, and automatic main-tree placement suggestions.
      </p>

      {errorMsg && (
        <p className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {errorMsg}
        </p>
      )}

      <div className="mt-3 space-y-3">
        {mainCluster && (
          <div
            className={`rounded-2xl border p-3 transition ${
              mainCluster.componentId === activeClusterId
                ? "border-teal-500 bg-teal-50/60"
                : "border-slate-200 bg-slate-50/70 hover:border-slate-300"
            }`}
          >
            <button
              type="button"
              onClick={() => onSelectCluster(mainCluster.componentId)}
              className="flex w-full items-center justify-between text-left"
            >
              <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <GitBranch className="h-3.5 w-3.5 text-teal-600" />
                Main Connected Tree
              </span>
              <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 shadow-2xs">
                {mainCluster.personIds.length}
              </span>
            </button>
          </div>
        )}

        {waitingSummaries.map((summary) => {
          const { cluster, members, internalLinks, submissions: subs, recommendations } =
            summary;
          const isActive = cluster.componentId === activeClusterId;
          const latestSub = subs[0];
          const isManualOpen = manualOpenId === cluster.componentId;

          return (
            <div
              key={cluster.componentId}
              className={`rounded-2xl border p-3.5 transition ${
                isActive
                  ? "border-teal-500 bg-teal-50/30"
                  : "border-amber-200 bg-amber-50/35"
              }`}
            >
              {/* Cluster Header */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onSelectCluster(cluster.componentId)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                >
                  <GitBranch className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span className="truncate text-xs font-bold text-slate-900">
                    {cluster.label}
                  </span>
                </button>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectCluster(cluster.componentId)}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {isActive ? "Viewing" : "Inspect Canvas"}
                  </button>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">
                    {cluster.personIds.length}
                  </span>
                </div>
              </div>

              {/* Submission Provenance & Bridge Request */}
              {latestSub && (
                <div className="mt-2 rounded-xl border border-amber-200/80 bg-white/90 px-2.5 py-2 text-[11px] text-slate-700">
                  <div className="flex flex-wrap items-center gap-1.5 font-medium text-amber-950">
                    <Clock className="h-3 w-3 shrink-0 text-amber-600" />
                    <span>
                      Submitted by <strong>{latestSub.submittedByName}</strong>
                    </span>
                    <span className="text-slate-400">
                      · {new Date(latestSub.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  {latestSub.anchorText && (
                    <p className="mt-1 text-slate-600">
                      Tried connecting as{" "}
                      <strong className="text-slate-900">
                        {formatRelationShort(latestSub.anchorRelation)}{" "}
                        &ldquo;{latestSub.anchorText}&rdquo;
                      </strong>
                    </p>
                  )}
                </div>
              )}

              {/* Internal Cluster Relationships */}
              {internalLinks.length > 0 && (
                <div className="mt-2 rounded-xl bg-white/80 px-2.5 py-1.5 text-[11px] text-slate-600 ring-1 ring-slate-200/70">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Inside this branch
                  </p>
                  {internalLinks.map((line, i) => (
                    <p key={i} className="mt-0.5 font-medium text-slate-700">
                      {line}
                    </p>
                  ))}
                </div>
              )}

              {/* Detailed Member Cards */}
              <div className="mt-2.5 space-y-1.5">
                {members.map(({ person, title, relationSummary }) => {
                  const blank = isUnnamedNode(person);
                  return (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => {
                        onSelectCluster(cluster.componentId);
                        onFocusPerson(person.id);
                      }}
                      className="flex w-full items-start gap-2.5 rounded-xl border border-slate-200/90 bg-white p-2 text-left transition hover:border-teal-400 hover:bg-teal-50/40"
                    >
                      {person.photoUrl ? (
                        <Image
                          src={person.photoUrl}
                          alt={title}
                          width={34}
                          height={34}
                          unoptimized
                          className="h-8.5 w-8.5 shrink-0 rounded-full object-cover ring-1 ring-slate-200"
                        />
                      ) : blank ? (
                        <div className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full border border-dashed border-amber-400 bg-amber-50 text-amber-700">
                          <HelpCircle className="h-4 w-4" />
                        </div>
                      ) : (
                        <div className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full bg-amber-600 text-[10px] font-bold text-white">
                          {title.slice(0, 2).toUpperCase()}
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-xs font-bold text-slate-900">
                            {title}
                          </span>
                          {person.isPlaceholder && !blank && (
                            <span className="rounded-full bg-amber-100 px-1.5 py-0.2 text-[9px] font-semibold text-amber-900">
                              Missing bridge
                            </span>
                          )}
                          {blank && (
                            <span className="rounded-full bg-amber-100 px-1.5 py-0.2 text-[9px] font-semibold text-amber-900">
                              Blank node
                            </span>
                          )}
                        </div>

                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-500">
                          {person.birthDate ? (
                            <span>b. {person.birthDate}</span>
                          ) : person.birthYear ? (
                            <span>b. {person.birthYear}</span>
                          ) : (
                            <span>Year unknown</span>
                          )}
                          {person.gender !== "unspecified" && (
                            <span className="capitalize">· {person.gender}</span>
                          )}
                          {!person.isLiving && <span>· In memory</span>}
                        </div>

                        {relationSummary && !blank && (
                          <p className="mt-0.5 truncate text-[10px] font-medium text-teal-800">
                            {relationSummary}
                          </p>
                        )}

                        {person.bio && (
                          <p className="mt-0.5 flex items-center gap-1 truncate text-[10px] text-slate-500">
                            <MapPin className="h-2.5 w-2.5 shrink-0 text-slate-400" />
                            {person.bio}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Automatic Placement Recommendations */}
              <div className="mt-3 rounded-xl border border-teal-200/80 bg-teal-50/50 p-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-teal-950">
                  <Sparkles className="h-3.5 w-3.5 text-teal-700" />
                  Recommended Placement
                </div>

                {recommendations.length > 0 ? (
                  <div className="mt-2 space-y-2">
                    {recommendations.map((rec) => (
                      <div
                        key={rec.id}
                        className="rounded-xl border border-teal-200 bg-white p-2 text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[10px] font-bold text-teal-900">
                            {rec.badge}
                          </span>
                          <button
                            type="button"
                            onClick={() => onFocusPerson(rec.targetPersonId)}
                            className="text-[10px] font-semibold text-teal-700 hover:underline"
                          >
                            View {rec.targetLabel}
                          </button>
                        </div>
                        <p className="mt-1 text-slate-700">{rec.reason}</p>

                        {role === "admin" && (
                          <button
                            type="button"
                            disabled={busyKey === rec.id}
                            onClick={async () => {
                              setBusyKey(rec.id);
                              setErrorMsg(null);
                              try {
                                if (rec.action === "merge_person" && onMergePerson) {
                                  await onMergePerson(
                                    rec.targetPersonId,
                                    rec.sourcePersonId
                                  );
                                } else if (
                                  rec.action === "link_relation" &&
                                  rec.relation &&
                                  onLinkPerson
                                ) {
                                  await onLinkPerson(
                                    rec.sourcePersonId,
                                    rec.targetPersonId,
                                    rec.relation
                                  );
                                }
                              } catch (err) {
                                setErrorMsg(
                                  err instanceof Error
                                    ? err.message
                                    : "Could not apply placement."
                                );
                              } finally {
                                setBusyKey(null);
                              }
                            }}
                            className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                            {busyKey === rec.id
                              ? "Connecting..."
                              : rec.action === "merge_person"
                                ? `Merge "${rec.sourceLabel}" with "${rec.targetLabel}"`
                                : `Connect as ${formatRelationShort(rec.relation ?? null)} "${rec.targetLabel}"`}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-[11px] text-slate-600">
                    No automatic name or generation match found yet — use manual connect below or ask another family member to add the missing in-between relative.
                  </p>
                )}
              </div>

              {/* Admin Manual Connect Tool inside Tray */}
              {role === "admin" && onLinkPerson && mainPersons.length > 0 && (
                <div className="mt-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (isManualOpen) {
                        setManualOpenId(null);
                      } else {
                        setManualOpenId(cluster.componentId);
                        setManualSubjectId(members[0]?.person.id ?? "");
                        setManualTargetId(mainPersons[0]?.id ?? "");
                        setErrorMsg(null);
                      }
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 hover:text-teal-800"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    {isManualOpen ? "Hide manual connect" : "Connect to Main Tree manually..."}
                  </button>

                  {isManualOpen && (
                    <div className="mt-2 space-y-1.5 rounded-xl border border-slate-200 bg-white p-2.5">
                      <select
                        value={manualSubjectId}
                        onChange={(e) => setManualSubjectId(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] text-slate-800"
                      >
                        {members.map(({ person, title }) => (
                          <option key={person.id} value={person.id}>
                            {title}
                          </option>
                        ))}
                      </select>

                      <select
                        value={manualRelation}
                        onChange={(e) =>
                          setManualRelation(e.target.value as AnchorRelationType)
                        }
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] text-slate-800"
                      >
                        <option value="child_of_anchor">is Child of...</option>
                        <option value="parent_of_anchor">is Parent of...</option>
                        <option value="sibling_of_anchor">is Sibling of...</option>
                        <option value="spouse_of_anchor">is Spouse/Partner of...</option>
                      </select>

                      <select
                        value={manualTargetId}
                        onChange={(e) => setManualTargetId(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] text-slate-800"
                      >
                        {mainPersons.map((p) => (
                          <option key={p.id} value={p.id}>
                            {formatPersonOptionLabel(graph, p)}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        disabled={
                          !manualSubjectId ||
                          !manualTargetId ||
                          busyKey === `manual_${cluster.componentId}`
                        }
                        onClick={async () => {
                          setBusyKey(`manual_${cluster.componentId}`);
                          setErrorMsg(null);
                          try {
                            await onLinkPerson(
                              manualSubjectId,
                              manualTargetId,
                              manualRelation
                            );
                            setManualOpenId(null);
                          } catch (err) {
                            setErrorMsg(
                              err instanceof Error ? err.message : "Could not connect."
                            );
                          } finally {
                            setBusyKey(null);
                          }
                        }}
                        className="w-full rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
                      >
                        {busyKey === `manual_${cluster.componentId}`
                          ? "Connecting..."
                          : "Connect to Main Tree"}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {waiting.length === 0 && (
          <div className="rounded-xl bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
            Every submitted family member is connected into the main tree!
          </div>
        )}
      </div>
    </div>
  );
}
