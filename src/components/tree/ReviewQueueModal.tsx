"use client";

import { useState } from "react";
import Image from "next/image";
import { AlertTriangle, Check, GitMerge, Split, X } from "lucide-react";
import { describePersonContext } from "@/lib/graph/labels";
import type { GraphState, PersonNode, SubmissionRecord } from "@/lib/graph/types";

interface ReviewQueueModalProps {
  open: boolean;
  submissions: SubmissionRecord[];
  graph: GraphState;
  onApproveMerge: (submissionId: string, targetPersonId: string) => Promise<void>;
  onKeepSeparate: (submissionId: string) => Promise<void>;
  onClose: () => void;
}

export function ReviewQueueModal({
  open,
  submissions,
  graph,
  onApproveMerge,
  onKeepSeparate,
  onClose,
}: ReviewQueueModalProps) {
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!open) return null;

  const pending = submissions.filter((s) => s.status === "needs_review");
  const personMap = new Map(graph.persons.map((p) => [p.id, p]));

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 p-0 sm:items-center sm:p-4">
      <div className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <GitMerge className="h-5 w-5 text-teal-700" />
            <h2 className="text-lg font-bold text-slate-900">
              Creator Match Review ({pending.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
            aria-label="Close review queue"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-1 text-sm text-slate-600">
          Confirm possible matches before merging branches so two different
          relatives with similar names are never accidentally combined.
        </p>

        <div className="mt-4 space-y-3">
          {pending.length === 0 ? (
            <div className="rounded-2xl bg-emerald-50 p-4 text-sm font-medium text-emerald-900">
              All clear — no fuzzy matches waiting for review.
            </div>
          ) : (
            pending.map((sub) => {
              const rawCandidateIds =
                sub.candidatePersonIds && sub.candidatePersonIds.length > 0
                  ? sub.candidatePersonIds
                  : sub.candidatePersonId
                    ? [sub.candidatePersonId]
                    : [];
              const candidates = rawCandidateIds
                .map((id) => personMap.get(id))
                .filter((p): p is PersonNode => Boolean(p));
              const hasMultiple = candidates.length >= 2;
              const pct = sub.matchScore ? Math.round(sub.matchScore * 100) : 0;

              return (
                <div
                  key={sub.id}
                  className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-amber-900">
                      Submitted by {sub.submittedByName} · {pct}% match confidence
                    </p>
                    {hasMultiple && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                        <AlertTriangle className="h-3 w-3" />
                        {candidates.length} Same-Name Matches
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-sm text-slate-800">
                    Entered anchor{" "}
                    <span className="font-bold">
                      &ldquo;{sub.anchorText}&rdquo;
                    </span>{" "}
                    {hasMultiple
                      ? "— multiple family members match this name. Pick the right one or keep separate:"
                      : "— is this the same person?"}
                  </p>

                  {candidates.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {candidates.map((cand) => {
                        const ctx = describePersonContext(graph, cand);
                        return (
                          <div
                            key={cand.id}
                            className="flex flex-col justify-between gap-2 rounded-xl border border-amber-200/80 bg-white p-2.5 sm:flex-row sm:items-center"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              {cand.photoUrl ? (
                                <Image
                                  src={cand.photoUrl}
                                  alt={cand.displayName}
                                  width={36}
                                  height={36}
                                  unoptimized
                                  className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-slate-200"
                                />
                              ) : (
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-700 text-xs font-bold text-white">
                                  {cand.displayName.slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold text-slate-900">
                                  {cand.displayName}
                                </p>
                                <p className="truncate text-[11px] text-slate-500">
                                  {ctx.fullContext || "Existing tree member"}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={busyId === sub.id}
                              onClick={async () => {
                                setBusyId(sub.id);
                                try {
                                  await onApproveMerge(sub.id, cand.id);
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                              className="inline-flex shrink-0 items-center justify-center gap-1 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Merge Here
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="mt-3 flex">
                    <button
                      type="button"
                      disabled={busyId === sub.id}
                      onClick={async () => {
                        setBusyId(sub.id);
                        try {
                          await onKeepSeparate(sub.id);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Split className="h-4 w-4" />
                      No, Keep Separate (New Distinct Person)
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
