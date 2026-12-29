"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
  type OnNodesChange,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Download,
  GitMerge,
  Globe,
  History,
  Layers,
  Leaf,
  Maximize2,
  Move,
  Plus,
  Redo2,
  RotateCcw,
  Search,
  Share2,
  Sparkles,
  TreePine,
  Undo2,
  X,
} from "lucide-react";
import type { TreeBundle } from "@/lib/db/repository";
import { computeKinship, computeLineageBuckets } from "@/lib/graph/kinship";
import { translateKinship, type KinshipLanguage } from "@/lib/graph/kinship-i18n";
import {
  describePersonContext,
  getDuplicateNameSet,
  isUnnamedNode,
  resolveDisplayTitle,
} from "@/lib/graph/labels";
import {
  buildTreeLayout,
  computeViewportConfig,
  type GenerationFlowData,
  type PersonFlowData,
  type UnionFlowData,
} from "@/lib/graph/layout";
import { normalizeName, searchPersons } from "@/lib/graph/matcher";
import { withMediaToken } from "@/lib/security/media-url";
import type {
  AnchorRelationType,
  GenderOption,
  PersonNode as PersonModel,
  TreeLayoutOverrides,
  WaypointCoord,
} from "@/lib/graph/types";
import { ExportModal } from "./ExportModal";
import { FloatingTray } from "./FloatingTray";
import { GenerationNode } from "./GenerationNode";
import { HistoryModal } from "./HistoryModal";
import { PersonDrawer } from "./PersonDrawer";
import { PersonNode } from "./PersonNode";
import { ReviewQueueModal } from "./ReviewQueueModal";
import { ShareModal } from "./ShareModal";
import { TileEdge } from "./TileEdge";
import { UnionNode } from "./UnionNode";
import { GuidedTour, type TourStep } from "@/components/tutorial/GuidedTour";

const DEMO_TREE_TOKENS = new Set([
  "demo-admin-token",
  "demo-contrib-token",
  "demo-view-token",
]);

const TREE_TOUR_STEPS: TourStep[] = [
  {
    id: "tree-welcome",
    title: "Explore Your Family Tree",
    description:
      "Drag to move around, scroll or pinch to zoom, and click any person card to see details, set yourself as 'Me', or add children, parents, spouses, and siblings in 1 click.",
    tip: "Skip anytime with Skip tour or Esc — replay from the ? icon at the top.",
  },
  {
    id: "tree-search",
    targetSelector: '[data-tour="tree-search"]',
    title: "Jump to Anyone Fast",
    description:
      "Search by name (or relation label for blank cards) to smoothly pan straight to that person without losing your zoom level.",
  },
  {
    id: "tree-waiting",
    targetSelector: '[data-tour="tree-waiting"]',
    title: "Waiting Branches Tray",
    description:
      "If someone adds a relative whose connecting parent/grandparent is not on the tree yet, their branch waits safely here until a bridge is added or connected.",
  },
  {
    id: "tree-lang",
    targetSelector: '[data-tour="tree-lang"]',
    title: "Language & Tree Theme",
    description:
      "Switch relationship labels between English, Hindi, and Marathi — and toggle the Leaf icon for the warm Organic Parchment theme.",
  },
  {
    id: "tree-share",
    targetSelector: '[data-tour="tree-share"]',
    title: "Share on WhatsApp or Export",
    description:
      "Copy your WhatsApp Contributor link, Read-Only Viewer link, or private Admin link here. Use the Export button beside it for SVG, PNG, PDF, or GEDCOM downloads.",
  },
  {
    id: "tree-add",
    targetSelector: '[data-tour="tree-add"]',
    title: "Add Your Household",
    description:
      "Use Add Family to submit yourself, your immediate relatives, and one common relative — or click any card on the canvas to add instant blank nodes beside it.",
  },
  {
    id: "tree-help",
    targetSelector: '[data-tour="help-tour-btn"]',
    title: "Need Help Later?",
    description:
      "Tap this ? icon anytime to replay this quick walkthrough.",
  },
];

const nodeTypes = {
  personNode: PersonNode,
  unionNode: UnionNode,
  generationNode: GenerationNode,
};

const edgeTypes = {
  tile: TileEdge,
};

interface TreeCanvasInnerProps {
  token: string;
  initialBundle: TreeBundle;
}

function TreeCanvasInner({ token, initialBundle }: TreeCanvasInnerProps) {
  const { fitView, getNode, getViewport, setCenter } = useReactFlow();
  const [bundle, setBundle] = useState<TreeBundle>(initialBundle);
  const [activeClusterId, setActiveClusterId] = useState<string>(
    initialBundle.components[0]?.componentId ?? ""
  );
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [meId, setMeId] = useState<string | null>(null);
  const [kinshipLang, setKinshipLang] = useState<KinshipLanguage>("en");
  const [separateLines, setSeparateLines] = useState(true);
  const [splitAnchorMode, setSplitAnchorMode] = useState<"root" | "me">("root");
  const [lineageFilter, setLineageFilter] = useState<"all" | "maternal" | "paternal">(
    "all"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [trayOpen, setTrayOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [treeTheme, setTreeTheme] = useState<"tile" | "organic">("tile");
  const [editWiresMode, setEditWiresMode] = useState(false);
  const [layoutSaving, setLayoutSaving] = useState(false);
  const [layoutUndoStack, setLayoutUndoStack] = useState<TreeLayoutOverrides[]>([]);
  const [layoutRedoStack, setLayoutRedoStack] = useState<TreeLayoutOverrides[]>([]);
  const [liveSynced, setLiveSynced] = useState(true);
  const hasInitialFitRef = useRef(false);
  const lastClusterIdRef = useRef<string | null>(null);
  const etagRef = useRef<string | null>(null);

  const [layoutState, setLayoutState] = useState<{
    key: string;
    nodes: Node<PersonFlowData | UnionFlowData | GenerationFlowData>[];
    edges: Edge[];
  } | null>(null);

  const refreshBundle = useCallback(
    async (conditional = false) => {
      const headers: Record<string, string> = {};
      if (conditional && etagRef.current) {
        headers["If-None-Match"] = etagRef.current;
      }
      const res = await fetch(`/api/trees/${token}`, {
        cache: "no-store",
        headers,
      });
      if (res.status === 304) {
        setLiveSynced(true);
        return;
      }
      if (!res.ok) {
        setLiveSynced(false);
        return;
      }
      const nextEtag = res.headers.get("ETag");
      if (nextEtag) etagRef.current = nextEtag;
      const next: TreeBundle = await res.json();
      setLiveSynced(true);
      setBundle(next);
      if (!next.components.some((c) => c.componentId === activeClusterId)) {
        setActiveClusterId(next.components[0]?.componentId ?? "");
      }
    },
    [token, activeClusterId]
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (layoutSaving) return;
      void refreshBundle(true);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [refreshBundle, layoutSaving]);

  const activeCluster = useMemo(
    () =>
      bundle.components.find((c) => c.componentId === activeClusterId) ??
      bundle.components[0],
    [bundle.components, activeClusterId]
  );

  const kinshipLabels = useMemo(() => {
    const map = new Map<string, string>();
    if (!meId) return map;
    for (const p of bundle.graph.persons) {
      if (p.id === meId) continue;
      const res = computeKinship(bundle.graph, meId, p.id);
      if (res) map.set(p.id, translateKinship(res, kinshipLang));
    }
    return map;
  }, [bundle.graph, meId, kinshipLang]);

  const dimmedIds = useMemo(() => {
    if (!meId || lineageFilter === "all") return undefined;
    const { maternalIds, paternalIds } = computeLineageBuckets(bundle.graph, meId);
    const keepSet = lineageFilter === "maternal" ? maternalIds : paternalIds;
    const dimmed = new Set<string>();
    for (const p of bundle.graph.persons) {
      if (!keepSet.has(p.id)) dimmed.add(p.id);
    }
    return dimmed;
  }, [bundle.graph, meId, lineageFilter]);

  const effectiveBilateralAnchorId =
    splitAnchorMode === "me" && meId ? meId : bundle.graph.rootPersonId;

  const layoutOverrides = useMemo<TreeLayoutOverrides>(
    () => bundle.graph.layoutOverrides ?? { nodes: {}, edges: {} },
    [bundle.graph.layoutOverrides]
  );

  const hasCustomLayout =
    Object.keys(layoutOverrides.nodes).length > 0 ||
    Object.keys(layoutOverrides.edges).length > 0;

  const overridesKey = useMemo(
    () =>
      JSON.stringify({
        nodes: Object.entries(layoutOverrides.nodes).sort(([a], [b]) =>
          a.localeCompare(b)
        ),
        edges: Object.entries(layoutOverrides.edges).sort(([a], [b]) =>
          a.localeCompare(b)
        ),
      }),
    [layoutOverrides]
  );

  const canEditWires = bundle.role === "admin" && editWiresMode;

  const persistLayoutOverrides = useCallback(
    async (
      nextOverrides: TreeLayoutOverrides,
      recordHistory = true
    ) => {
      if (bundle.role !== "admin") return;
      if (recordHistory) {
        setLayoutUndoStack((prev) => [...prev.slice(-19), layoutOverrides]);
        setLayoutRedoStack([]);
      }
      setBundle((prev) => ({
        ...prev,
        graph: {
          ...prev.graph,
          layoutOverrides: nextOverrides,
        },
      }));
      setLayoutSaving(true);
      try {
        const res = await fetch(`/api/trees/${token}/review`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "save_layout_overrides",
            layoutOverrides: nextOverrides,
          }),
        });
        if (!res.ok) {
          await refreshBundle();
        }
      } finally {
        setLayoutSaving(false);
      }
    },
    [bundle.role, token, refreshBundle, layoutOverrides]
  );

  const handleUndoLayout = useCallback(() => {
    if (bundle.role !== "admin" || layoutUndoStack.length === 0) return;
    const previous = layoutUndoStack[layoutUndoStack.length - 1];
    setLayoutUndoStack((s) => s.slice(0, -1));
    setLayoutRedoStack((s) => [...s.slice(-19), layoutOverrides]);
    void persistLayoutOverrides(previous, false);
  }, [bundle.role, layoutUndoStack, layoutOverrides, persistLayoutOverrides]);

  const handleRedoLayout = useCallback(() => {
    if (bundle.role !== "admin" || layoutRedoStack.length === 0) return;
    const next = layoutRedoStack[layoutRedoStack.length - 1];
    setLayoutRedoStack((s) => s.slice(0, -1));
    setLayoutUndoStack((s) => [...s.slice(-19), layoutOverrides]);
    void persistLayoutOverrides(next, false);
  }, [bundle.role, layoutRedoStack, layoutOverrides, persistLayoutOverrides]);

  useEffect(() => {
    if (bundle.role !== "admin") return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedoLayout();
        } else {
          handleUndoLayout();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [bundle.role, handleUndoLayout, handleRedoLayout]);

  const handleCommitWaypoints = useCallback(
    (edgeId: string, waypoints: WaypointCoord[]) => {
      if (bundle.role !== "admin") return;
      void persistLayoutOverrides({
        nodes: layoutOverrides.nodes,
        edges: {
          ...layoutOverrides.edges,
          [edgeId]: waypoints,
        },
      });
    },
    [bundle.role, layoutOverrides, persistLayoutOverrides]
  );

  const handleResetEdge = useCallback(
    (edgeId: string) => {
      if (bundle.role !== "admin") return;
      if (!layoutOverrides.edges[edgeId]) return;
      const nextEdges = { ...layoutOverrides.edges };
      delete nextEdges[edgeId];
      void persistLayoutOverrides({
        nodes: layoutOverrides.nodes,
        edges: nextEdges,
      });
    },
    [bundle.role, layoutOverrides, persistLayoutOverrides]
  );

  const handleResetAllLayout = useCallback(async () => {
    if (bundle.role !== "admin") return;
    setBundle((prev) => ({
      ...prev,
      graph: {
        ...prev.graph,
        layoutOverrides: { nodes: {}, edges: {} },
      },
    }));
    setLayoutSaving(true);
    try {
      const res = await fetch(`/api/trees/${token}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset_layout_overrides" }),
      });
      if (!res.ok) {
        await refreshBundle();
      }
    } finally {
      setLayoutSaving(false);
    }
  }, [bundle.role, token, refreshBundle]);

  const handleNodesChange: OnNodesChange<
    Node<PersonFlowData | UnionFlowData | GenerationFlowData>
  > = useCallback(
    (changes) => {
      if (bundle.role !== "admin") return;
      setLayoutState((prev) =>
        prev
          ? {
              ...prev,
              nodes: changes.applyTo(prev.nodes),
            }
          : prev
      );
    },
    [bundle.role]
  );

  const layoutKey = `${bundle.graph.persons.length}:${bundle.graph.unions.length}:${bundle.graph.persons.map((p) => p.displayName).join(",")}:${activeCluster?.componentId ?? ""}:${meId ?? ""}:${kinshipLang}:${separateLines ? 1 : 0}:${splitAnchorMode}:${effectiveBilateralAnchorId ?? ""}:${lineageFilter}:${selectedPersonId ?? ""}:${overridesKey}:${canEditWires ? 1 : 0}`;
  const layoutLoading = !layoutState;
  const nodes = useMemo(() => layoutState?.nodes ?? [], [layoutState]);
  const edges = layoutState?.edges ?? [];
  const viewportConfig = useMemo(() => computeViewportConfig(nodes), [nodes]);

  const displayGraph = useMemo(() => {
    if (!bundle.mediaToken) return bundle.graph;
    return {
      ...bundle.graph,
      persons: bundle.graph.persons.map((p) =>
        p.photoUrl
          ? { ...p, photoUrl: withMediaToken(p.photoUrl, bundle.mediaToken) }
          : p
      ),
    };
  }, [bundle.graph, bundle.mediaToken]);

  useEffect(() => {
    let cancelled = false;
    const filterSet = activeCluster
      ? new Set(activeCluster.personIds)
      : undefined;
    const currentClusterId = activeCluster?.componentId ?? "";
    const shouldFitViewport =
      !hasInitialFitRef.current ||
      lastClusterIdRef.current !== currentClusterId;

    buildTreeLayout(displayGraph, {
      personIdsFilter: filterSet,
      meId,
      highlightedId: selectedPersonId,
      dimmedIds,
      kinshipLabels,
      kinshipLang,
      separateLines,
      bilateralAnchorId: effectiveBilateralAnchorId,
      nodePositionOverrides: layoutOverrides.nodes,
      edgeWaypointOverrides: layoutOverrides.edges,
      canEditWires,
      onCommitWaypoints: handleCommitWaypoints,
      onResetEdge: handleResetEdge,
    })
      .then((res) => {
        if (cancelled) return;
        setLayoutState({
          key: layoutKey,
          nodes: res.nodes,
          edges: res.edges,
        });
        if (shouldFitViewport && res.nodes.length > 0) {
          hasInitialFitRef.current = true;
          lastClusterIdRef.current = currentClusterId;
          setTimeout(() => {
            if (!cancelled) {
              fitView({ padding: 0.25, duration: 280 });
            }
          }, 60);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLayoutState((prev) => ({
            key: layoutKey,
            nodes: prev?.nodes ?? [],
            edges: prev?.edges ?? [],
          }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    displayGraph,
    activeCluster,
    meId,
    selectedPersonId,
    dimmedIds,
    kinshipLabels,
    kinshipLang,
    separateLines,
    effectiveBilateralAnchorId,
    layoutOverrides,
    canEditWires,
    handleCommitWaypoints,
    handleResetEdge,
    layoutKey,
    fitView,
  ]);

  const duplicateNames = useMemo(
    () => getDuplicateNameSet(bundle.graph.persons),
    [bundle.graph.persons]
  );

  const focalLineageBuckets = useMemo(() => {
    const anchor = meId ?? bundle.graph.rootPersonId;
    return anchor ? computeLineageBuckets(bundle.graph, anchor) : undefined;
  }, [bundle.graph, meId]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return [];
    const byName = searchPersons(bundle.graph.persons, q, 8);
    const seen = new Set(byName.map((p) => p.id));
    const lowQ = q.toLowerCase();
    const byRelLabel = bundle.graph.persons.filter((p) => {
      if (seen.has(p.id) || !isUnnamedNode(p)) return false;
      const title = resolveDisplayTitle(bundle.graph, p, kinshipLang).toLowerCase();
      return title.includes(lowQ);
    });
    return [...byName, ...byRelLabel].slice(0, 8);
  }, [bundle.graph, searchQuery, kinshipLang]);

  const selectedPerson: PersonModel | null = useMemo(
    () => bundle.graph.persons.find((p) => p.id === selectedPersonId) ?? null,
    [bundle.graph.persons, selectedPersonId]
  );

  const mePerson = useMemo(
    () => bundle.graph.persons.find((p) => p.id === meId) ?? null,
    [bundle.graph.persons, meId]
  );

  const waitingCount = bundle.components.filter((c) => !c.isMain).length;
  const reviewCount = bundle.submissions.filter(
    (s) => s.status === "needs_review"
  ).length;

  function focusPerson(personId: string) {
    const ownerCluster = bundle.components.find((c) =>
      c.personIds.includes(personId)
    );
    const switchedCluster = Boolean(
      ownerCluster && ownerCluster.componentId !== activeClusterId
    );
    if (ownerCluster && switchedCluster) {
      lastClusterIdRef.current = ownerCluster.componentId;
      setActiveClusterId(ownerCluster.componentId);
    }
    setSelectedPersonId(personId);
    setSearchOpen(false);
    setSearchQuery("");
    setTimeout(() => {
      const target = getNode(personId);
      const { zoom } = getViewport();
      if (target) {
        const w = target.measured?.width ?? 196;
        const h = target.measured?.height ?? 88;
        setCenter(target.position.x + w / 2, target.position.y + h / 2, {
          zoom,
          duration: 320,
        });
      } else if (switchedCluster) {
        fitView({ nodes: [{ id: personId }], padding: 0.9, duration: 350 });
      }
    }, 120);
  }

  async function handleAdminAction(payload: Record<string, unknown>) {
    const res = await fetch(`/api/trees/${token}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error ?? "Action failed");
    }
    await refreshBundle();
  }

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[#FAF8F3]">
      {/* Responsive Top Navigation Bar */}
      <header className="z-20 overflow-x-hidden border-b border-slate-200/80 bg-white/95 px-3 py-2.5 backdrop-blur sm:px-5">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white shadow-xs"
              title="KinWeave Home"
            >
              <TreePine className="h-5 w-5" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-bold text-slate-900 sm:text-base">
                  {bundle.graph.title}
                </h1>
                {!bundle.cloudMode && (
                  <span className="hidden rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 sm:inline-block">
                    Local Demo
                  </span>
                )}
              </div>
              <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <span
                  className={`inline-block h-1.5 w-1.5 rounded-full ${
                    liveSynced ? "bg-emerald-500" : "bg-amber-400"
                  }`}
                  title={liveSynced ? "Live sync active" : "Reconnecting..."}
                />
                <span>
                  {bundle.graph.persons.length} members ·{" "}
                  {activeCluster?.isMain
                    ? "Main Tree"
                    : activeCluster?.label ?? "Branch"}
                </span>
              </p>
            </div>
          </div>

          {/* Search input */}
          <div className="relative order-3 w-full sm:order-2 sm:w-64 md:w-72" data-tour="tree-search">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Find person by name..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-8 text-xs text-slate-900 outline-none transition focus:border-teal-500 focus:bg-white sm:text-sm"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSearchOpen(false);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}

            {searchOpen && searchResults.length > 0 && (
              <div className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-64 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl">
                {searchResults.map((p) => {
                  const pTitle = resolveDisplayTitle(bundle.graph, p, kinshipLang);
                  const blank = isUnnamedNode(p);
                  const ctx = describePersonContext(
                    bundle.graph,
                    p,
                    meId,
                    focalLineageBuckets
                  );
                  const isDup =
                    !blank &&
                    duplicateNames.has(normalizeName(p.displayName));
                  const relLabel = kinshipLabels.get(p.id);
                  const subParts = [
                    relLabel,
                    blank ? ctx.lineageSideLabel : ctx.relationText,
                    blank ? null : ctx.lineageSideLabel,
                    ctx.birthText,
                  ].filter(Boolean);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => focusPerson(p.id)}
                      className="flex w-full items-start justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs hover:bg-teal-50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-semibold text-slate-900">
                            {pTitle}
                          </span>
                          {isDup && (
                            <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.2 text-[9px] font-semibold text-amber-800">
                              Same name
                            </span>
                          )}
                        </div>
                        {subParts.length > 0 && (
                          <p className="mt-0.5 truncate text-[11px] text-slate-500">
                            {subParts.join(" · ")}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="order-2 flex w-full flex-wrap items-center gap-1.5 sm:order-3 sm:w-auto sm:justify-end sm:gap-2">
            <button
              type="button"
              onClick={() => fitView({ padding: 0.25, duration: 300 })}
              title="Recenter and fit the whole tree in view"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Maximize2 className="h-3.5 w-3.5 text-teal-700" />
              <span className="hidden xl:inline text-[11px]">Fit Tree</span>
            </button>

            <button
              type="button"
              onClick={() => setSeparateLines((v) => !v)}
              title={
                separateLines
                  ? "Separated wires (no overlap) — click for compact shared lines"
                  : "Compact shared wires — click to separate parallel parent lines"
              }
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                separateLines
                  ? "border-teal-200 bg-teal-50/70 text-teal-900 hover:bg-teal-100/70"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <span className="whitespace-nowrap text-[11px]">
                Lines: {separateLines ? "Separated" : "Compact"}
              </span>
            </button>

            <label
              data-tour="tree-lang"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700"
            >
              <Globe className="h-3.5 w-3.5 text-teal-700" />
              <select
                aria-label="Relationship language"
                value={kinshipLang}
                onChange={(e) => setKinshipLang(e.target.value as KinshipLanguage)}
                className="bg-transparent text-xs font-semibold text-slate-800 outline-none"
              >
                <option value="en">EN</option>
                <option value="hi">हिन्दी</option>
                <option value="mr">मराठी</option>
              </select>
            </label>

            <button
              type="button"
              data-tour="tree-waiting"
              onClick={() => setTrayOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                waitingCount > 0
                  ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Layers className="h-4 w-4" />
              <span className="hidden md:inline">Waiting</span>
              <span className="rounded-full bg-white/90 px-1.5 py-0.2 text-[10px] font-bold">
                {waitingCount}
              </span>
            </button>

            {bundle.role === "admin" && (
              <>
                <button
                  type="button"
                  onClick={() => setEditWiresMode((v) => !v)}
                  title={
                    editWiresMode
                      ? "Hide wire drag handles (cards stay draggable)"
                      : "Show wire handles so you can move connections (double-click a handle to reset)"
                  }
                  className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                    editWiresMode
                      ? "border-amber-400 bg-amber-50 text-amber-900 shadow-2xs"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <Move className="h-3.5 w-3.5" />
                  <span className="hidden lg:inline">
                    {editWiresMode ? "Editing Wires" : "Edit Wires"}
                  </span>
                </button>
                {hasCustomLayout && (
                  <button
                    type="button"
                    onClick={() => void handleResetAllLayout()}
                    disabled={layoutSaving}
                    title="Reset all custom card and wire positions back to automatic tile layout"
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span className="hidden lg:inline">Reset Layout</span>
                  </button>
                )}
              </>
            )}

            {bundle.role === "admin" && (
              <>
                {layoutUndoStack.length > 0 && (
                  <button
                    type="button"
                    onClick={handleUndoLayout}
                    title="Undo last card/wire move (Ctrl+Z)"
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                  </button>
                )}
                {layoutRedoStack.length > 0 && (
                  <button
                    type="button"
                    onClick={handleRedoLayout}
                    title="Redo card/wire move (Ctrl+Shift+Z)"
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Redo2 className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setHistoryOpen(true)}
                  title="Activity history & undo snapshots"
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <History className="h-3.5 w-3.5" />
                  <span className="hidden lg:inline">History</span>
                </button>
              </>
            )}

            {bundle.role === "admin" && (
              <button
                type="button"
                onClick={() => setReviewOpen(true)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                  reviewCount > 0
                    ? "border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <GitMerge className="h-4 w-4" />
                <span className="hidden md:inline">Review</span>
                {reviewCount > 0 && (
                  <span className="rounded-full bg-rose-600 px-1.5 py-0.2 text-[10px] font-bold text-white">
                    {reviewCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                setTreeTheme((t) => (t === "tile" ? "organic" : "tile"))
              }
              title={
                treeTheme === "organic"
                  ? "Switch back to clean structured Tile theme"
                  : "Switch to warm hand-drawn Organic Parchment theme"
              }
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                treeTheme === "organic"
                  ? "border-amber-400 bg-amber-50 text-amber-900 shadow-2xs"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Leaf className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">
                {treeTheme === "organic" ? "Organic" : "Tile"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setExportOpen(true)}
              title="Export SVG, PNG, PDF Print View, or GEDCOM"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" />
              <span className="hidden lg:inline">Export</span>
            </button>

            <button
              type="button"
              data-tour="tree-share"
              onClick={() => setShareOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Share2 className="h-4 w-4" />
              <span className="hidden sm:inline">Share</span>
            </button>

            {bundle.role !== "viewer" && (
              <Link
                href={`/t/${token}/join`}
                data-tour="tree-add"
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-teal-800"
              >
                <Plus className="h-4 w-4" />
                <span>Add Family</span>
              </Link>
            )}

            <GuidedTour
              storageKey={
                DEMO_TREE_TOKENS.has(token)
                  ? "kinweave_tour_tree_demo_v1"
                  : "kinweave_tour_tree_real_v1"
              }
              steps={TREE_TOUR_STEPS}
              triggerTitle="How to use the family tree (replay tour)"
            />
          </div>
        </div>
      </header>

      {/* Bilateral Dad Left / Mom Right Legend + Split Anchor Toggle */}
      <div className="z-10 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 bg-white/80 px-4 py-1.5 text-[11px] text-slate-700 backdrop-blur">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-semibold text-blue-800">
            <span className="h-2.5 w-2.5 rounded-full bg-blue-700" />
            Dad&apos;s Side (Left)
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-teal-800">
            <span className="h-2.5 w-2.5 rounded-full bg-teal-700" />
            Core / Center
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-rose-800">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-700" />
            Mom&apos;s Side (Right)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {bundle.role === "admin" && (
            <span className="hidden text-[10px] font-medium text-slate-500 xl:inline">
              {layoutSaving
                ? "Saving layout..."
                : editWiresMode
                  ? "Drag wire handles to move · Double-click handle to reset"
                  : "Admin: Drag cards anytime · Toggle Edit Wires for connections"}
            </span>
          )}
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Split around:
          </span>
          <div className="flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setSplitAnchorMode("root")}
              className={`rounded-md px-2 py-0.5 transition ${
                splitAnchorMode === "root" || !meId
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Creator (Root)
            </button>
            <button
              type="button"
              disabled={!meId}
              title={
                meId
                  ? "Split Left/Right around your selected 'Viewing as Me' node"
                  : "Click any person -> Set as Me to enable splitting around them"
              }
              onClick={() => setSplitAnchorMode("me")}
              className={`rounded-md px-2 py-0.5 transition disabled:cursor-not-allowed disabled:opacity-45 ${
                splitAnchorMode === "me" && meId
                  ? "bg-teal-700 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Viewing as Me
            </button>
          </div>
        </div>
      </div>

      {/* Active Kinship Bar + Mom's Side / Dad's Side Filter */}
      {mePerson && (
        <div className="z-10 flex flex-wrap items-center justify-between gap-2 bg-teal-900 px-4 py-1.5 text-xs text-white">
          <span className="flex items-center gap-1.5 truncate">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-teal-300" />
            <span className="truncate">
              Viewing as{" "}
              <strong className="font-bold">
                {resolveDisplayTitle(bundle.graph, mePerson, kinshipLang)}
              </strong>
            </span>
          </span>
          <div className="flex items-center gap-1.5">
            {(["all", "maternal", "paternal"] as const).map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => setLineageFilter(side)}
                className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold transition ${
                  lineageFilter === side
                    ? "bg-white text-teal-950 shadow-2xs"
                    : "bg-white/10 text-teal-100 hover:bg-white/20"
                }`}
              >
                {side === "all"
                  ? "All"
                  : side === "maternal"
                    ? "Mom's Side"
                    : "Dad's Side"}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setMeId(null);
                setLineageFilter("all");
              }}
              className="rounded-lg bg-white/15 px-2 py-0.5 font-semibold hover:bg-white/25"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Main Pan / Zoom Graph Canvas */}
      <div className="relative flex-1">
        {layoutLoading && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-[#FAF8F3]/60 backdrop-blur-[1px]">
            <div className="rounded-2xl bg-white px-4 py-2 text-xs font-semibold text-slate-600 shadow">
              Laying out generations...
            </div>
          </div>
        )}

        <ReactFlow
          nodes={nodes}
          edges={edges.map((e) => ({
            ...e,
            data: { ...(e.data ?? {}), theme: treeTheme },
            style:
              treeTheme === "organic"
                ? {
                    ...(e.style ?? {}),
                    stroke: "#6f5638",
                    strokeWidth: 2.8,
                    strokeOpacity: 0.85,
                  }
                : e.style,
          }))}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          className={
            treeTheme === "organic"
              ? "bg-[#f4ebd6] [&_.react-flow__node-personNode>div]:!rounded-3xl [&_.react-flow__node-personNode>div]:!font-serif [&_.react-flow__node-personNode>div]:!shadow-md"
              : "bg-[#FAF8F3]"
          }
          nodesDraggable={bundle.role === "admin"}
          nodeDragThreshold={6}
          onNodesChange={handleNodesChange}
          onNodeDragStop={(_event, node) => {
            if (bundle.role !== "admin" || node.type !== "personNode") return;
            const snappedX = Math.round(node.position.x / 16) * 16;
            const snappedY = Math.round(node.position.y / 16) * 16;
            const existing = layoutOverrides.nodes[node.id];
            if (existing && existing.x === snappedX && existing.y === snappedY) {
              return;
            }
            void persistLayoutOverrides({
              nodes: {
                ...layoutOverrides.nodes,
                [node.id]: { x: snappedX, y: snappedY },
              },
              edges: layoutOverrides.edges,
            });
          }}
          onNodeClick={(_event, node) => {
            if (node.type === "personNode") {
              setSelectedPersonId(node.id);
            }
          }}
          translateExtent={viewportConfig.translateExtent}
          minZoom={viewportConfig.minZoom}
          maxZoom={viewportConfig.maxZoom}
          proOptions={{ hideAttribution: true }}
        >
          <Background
            color={treeTheme === "organic" ? "#c2b08d" : "#d6d3c9"}
            gap={24}
            size={treeTheme === "organic" ? 1.5 : 1.2}
          />
          <Controls
            className="!rounded-xl !border-slate-200 !bg-white !shadow-md"
            fitViewOptions={{ padding: 0.25 }}
          />
          <MiniMap
            className="hidden !rounded-xl !border-slate-200 !bg-white/95 sm:block"
            nodeColor={(n) => {
              if (n.type === "generationNode") return "transparent";
              return (
                ((n.data as PersonFlowData | undefined)?.branchColor as string) ??
                "#0f766e"
              );
            }}
          />
        </ReactFlow>
      </div>

      {/* Side Drawers & Modals */}
      <FloatingTray
        open={trayOpen}
        clusters={bundle.components}
        activeClusterId={activeCluster?.componentId ?? ""}
        graph={displayGraph}
        submissions={bundle.submissions}
        role={bundle.role}
        onSelectCluster={(id) => setActiveClusterId(id)}
        onFocusPerson={focusPerson}
        onLinkPerson={
          bundle.role === "admin"
            ? async (
                subjectPersonId: string,
                anchorPersonId: string,
                relation: AnchorRelationType
              ) => {
                await handleAdminAction({
                  action: "link_persons",
                  subjectPersonId,
                  anchorPersonId,
                  relation,
                });
              }
            : undefined
        }
        onMergePerson={
          bundle.role === "admin"
            ? async (canonicalPersonId: string, duplicatePersonId: string) => {
                await handleAdminAction({
                  action: "merge_persons",
                  canonicalPersonId,
                  duplicatePersonId,
                });
              }
            : undefined
        }
        onClose={() => setTrayOpen(false)}
      />

      <PersonDrawer
        key={selectedPerson?.id ?? "none"}
        token={token}
        person={selectedPerson}
        graph={bundle.graph}
        mediaToken={bundle.mediaToken}
        role={bundle.role}
        meId={meId}
        kinshipLang={kinshipLang}
        onChangeKinshipLang={setKinshipLang}
        onSetAsMe={(id) => {
          setMeId(id);
          setLineageFilter("all");
        }}
        onSetAsRoot={
          bundle.role === "admin"
            ? async (personId) => {
                await handleAdminAction({
                  action: "set_root_person",
                  rootPersonId: personId,
                });
              }
            : undefined
        }
        onSelectPerson={(id) => focusPerson(id)}
        onClose={() => setSelectedPersonId(null)}
        onQuickAdd={
          bundle.role !== "viewer"
            ? async (person, relation) => {
                const res = await fetch(`/api/trees/${token}/quick-add`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    anchorPersonId: person.id,
                    relation,
                    displayName: "",
                    isUnknownName: true,
                    gender: "unspecified",
                    isLiving: true,
                  }),
                });
                const data = (await res.json().catch(() => ({}))) as {
                  personId?: string;
                  displayName?: string;
                  error?: string;
                };
                if (!res.ok) {
                  throw new Error(data.error ?? "Could not add relative.");
                }
                await refreshBundle();
                if (data.personId) {
                  return {
                    personId: data.personId,
                    displayName: data.displayName ?? "Unnamed Relative",
                  };
                }
              }
            : undefined
        }
        onUpdatePerson={
          bundle.role !== "viewer"
            ? async (payload: {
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
              }) => {
                const res = await fetch(`/api/trees/${token}/person`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(payload),
                });
                if (!res.ok) {
                  const data = await res.json().catch(() => ({}));
                  throw new Error(data.error ?? "Update failed");
                }
                await refreshBundle();
              }
            : undefined
        }
        onLinkPerson={
          bundle.role === "admin"
            ? async (
                subjectPersonId: string,
                anchorPersonId: string,
                relation: AnchorRelationType,
                options?: { sharedParentId?: string | null; targetUnionId?: string | null }
              ) => {
                await handleAdminAction({
                  action: "link_persons",
                  subjectPersonId,
                  anchorPersonId,
                  relation,
                  sharedParentId: options?.sharedParentId ?? null,
                  targetUnionId: options?.targetUnionId ?? null,
                });
              }
            : undefined
        }
        onUnlinkPerson={
          bundle.role === "admin"
            ? async (subjectPersonId, otherPersonId, kind) => {
                await handleAdminAction({
                  action: "unlink_persons",
                  subjectPersonId,
                  otherPersonId,
                  kind,
                });
              }
            : undefined
        }
        onReassignChildUnion={
          bundle.role === "admin"
            ? async (childPersonId, parentPersonId, targetUnionId) => {
                await handleAdminAction({
                  action: "reassign_child_union",
                  childPersonId,
                  parentPersonId,
                  targetUnionId,
                });
              }
            : undefined
        }
        onUpdateUnion={
          bundle.role === "admin"
            ? async (payload) => {
                await handleAdminAction({
                  action: "update_union",
                  ...payload,
                });
              }
            : undefined
        }
        onClearPerson={
          bundle.role === "admin"
            ? async (personId: string) => {
                await handleAdminAction({
                  action: "clear_person",
                  personId,
                });
              }
            : undefined
        }
        onDeletePerson={
          bundle.role === "admin"
            ? async (personId: string, mode: "single" | "cascade") => {
                await handleAdminAction({
                  action: "delete_person",
                  personId,
                  mode,
                });
                setSelectedPersonId(null);
                if (meId === personId) setMeId(null);
              }
            : undefined
        }
      />

      <ShareModal
        open={shareOpen}
        treeTitle={bundle.graph.title}
        currentToken={token}
        role={bundle.role}
        shareTokens={bundle.shareTokens}
        onClose={() => setShareOpen(false)}
      />

      <ReviewQueueModal
        open={reviewOpen}
        submissions={bundle.submissions}
        graph={displayGraph}
        onApproveMerge={async (submissionId, targetPersonId) => {
          await handleAdminAction({
            action: "approve_merge",
            submissionId,
            targetPersonId,
          });
        }}
        onKeepSeparate={async (submissionId) => {
          await handleAdminAction({
            action: "keep_separate",
            submissionId,
          });
        }}
        onClose={() => setReviewOpen(false)}
      />

      <HistoryModal
        open={historyOpen}
        token={token}
        onRestore={async (auditLogId) => {
          await handleAdminAction({
            action: "restore_snapshot",
            auditLogId,
          });
        }}
        onClose={() => setHistoryOpen(false)}
      />

      <ExportModal
        open={exportOpen}
        graph={bundle.graph}
        nodes={nodes}
        edges={edges}
        theme={treeTheme}
        languageLabel={
          kinshipLang === "hi"
            ? "Hindi"
            : kinshipLang === "mr"
              ? "Marathi"
              : "English"
        }
        onClose={() => setExportOpen(false)}
      />
    </div>
  );
}

export function TreeCanvas(props: TreeCanvasInnerProps) {
  return (
    <ReactFlowProvider>
      <TreeCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
