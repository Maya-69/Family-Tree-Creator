"use client";

import { GitBranch, Layers, X } from "lucide-react";
import { isUnnamedNode, resolveDisplayTitle } from "@/lib/graph/labels";
import type { ComponentCluster, GraphState } from "@/lib/graph/types";

interface FloatingTrayProps {
  open: boolean;
  clusters: ComponentCluster[];
  activeClusterId: string;
  graph: GraphState;
  onSelectCluster: (componentId: string) => void;
  onFocusPerson: (personId: string) => void;
  onClose: () => void;
}

export function FloatingTray({
  open,
  clusters,
  activeClusterId,
  graph,
  onSelectCluster,
  onFocusPerson,
  onClose,
}: FloatingTrayProps) {
  if (!open) return null;

  const personMap = new Map(graph.persons.map((p) => [p.id, p]));
  const waiting = clusters.filter((c) => !c.isMain);

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 max-h-[70vh] overflow-y-auto rounded-t-3xl border-t border-slate-200 bg-white p-4 shadow-2xl md:inset-auto md:top-24 md:left-4 md:w-80 md:max-h-[calc(100vh-14rem)] md:rounded-2xl md:border">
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
        Submissions whose common relative isn&apos;t in the main tree yet wait cleanly
        here until a bridge is added.
      </p>

      <div className="mt-3 space-y-2.5">
        {clusters.map((cluster) => {
          const isActive = cluster.componentId === activeClusterId;
          return (
            <div
              key={cluster.componentId}
              className={`rounded-2xl border p-3 transition ${
                isActive
                  ? "border-teal-500 bg-teal-50/60"
                  : "border-slate-200 bg-slate-50/70 hover:border-slate-300"
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectCluster(cluster.componentId)}
                className="flex w-full items-center justify-between text-left"
              >
                <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <GitBranch
                    className={`h-3.5 w-3.5 ${
                      cluster.isMain ? "text-teal-600" : "text-amber-600"
                    }`}
                  />
                  {cluster.isMain ? "Main Connected Tree" : cluster.label}
                </span>
                <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 shadow-2xs">
                  {cluster.personIds.length}
                </span>
              </button>

              {!cluster.isMain && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {cluster.personIds.map((id) => {
                    const p = personMap.get(id);
                    if (!p) return null;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          onSelectCluster(cluster.componentId);
                          onFocusPerson(id);
                        }}
                        className="rounded-lg bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 ring-1 ring-slate-200 hover:ring-teal-400"
                      >
                        {resolveDisplayTitle(graph, p)}
                        {p.isPlaceholder && !isUnnamedNode(p) ? " (needed)" : ""}
                      </button>
                    );
                  })}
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
