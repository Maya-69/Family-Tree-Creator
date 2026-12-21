"use client";

import { memo, useMemo, useRef, useState } from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  useReactFlow,
  type EdgeProps,
} from "@xyflow/react";
import {
  buildRoundedOrthogonalPath,
  type Waypoint,
} from "@/lib/graph/tile-router";
import { buildBotanicalBranchPath } from "@/lib/graph/export";

export interface TileEdgeData extends Record<string, unknown> {
  waypoints?: Waypoint[];
  hasCustomWaypoints?: boolean;
  canEditWires?: boolean;
  theme?: "tile" | "organic";
  onCommitWaypoints?: (edgeId: string, waypoints: Waypoint[]) => void;
  onResetEdge?: (edgeId: string) => void;
}

function snap8(val: number): number {
  return Math.round(val / 8) * 8;
}

export const TileEdge = memo(function TileEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style,
  data,
  selected,
  markerEnd,
}: EdgeProps) {
  const { screenToFlowPosition } = useReactFlow();
  const edgeData = data as TileEdgeData | undefined;
  const rawWaypoints = edgeData?.waypoints;

  const baseWaypoints = useMemo<Waypoint[]>(() => {
    if (rawWaypoints && rawWaypoints.length >= 2) {
      return [
        { x: sourceX, y: sourceY },
        ...rawWaypoints.slice(1, -1).map((p) => ({ ...p })),
        { x: targetX, y: targetY },
      ];
    }
    return [
      { x: sourceX, y: sourceY },
      { x: targetX, y: targetY },
    ];
  }, [rawWaypoints, sourceX, sourceY, targetX, targetY]);

  const [dragPoints, setDragPoints] = useState<Waypoint[] | null>(null);
  const dragPointsRef = useRef<Waypoint[] | null>(null);

  const activePoints = dragPoints ?? baseWaypoints;

  const organic = edgeData?.theme === "organic";
  let path: string;
  if (activePoints.length >= 2) {
    path = organic
      ? buildBotanicalBranchPath(activePoints)
      : buildRoundedOrthogonalPath(activePoints, 10);
  } else {
    [path] = getSmoothStepPath({
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
      borderRadius: 10,
    });
  }

  const showHandles = Boolean(edgeData?.canEditWires);

  // Build movable handle descriptors for internal orthogonal segments (or midpoint split on 2-pt wires)
  const handles = useMemo(() => {
    if (!showHandles) return [];
    const pts = activePoints;
    if (pts.length === 2) {
      const [a, b] = pts;
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      if (dist < 28) return [];
      const vertical = Math.abs(b.x - a.x) <= Math.abs(b.y - a.y);
      return [
        {
          kind: "split" as const,
          segIndex: 0,
          horizontalSegment: !vertical,
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
        },
      ];
    }

    const list: Array<{
      kind: "segment";
      segIndex: number;
      horizontalSegment: boolean;
      x: number;
      y: number;
    }> = [];

    for (let i = 1; i < pts.length - 2; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (Math.hypot(b.x - a.x, b.y - a.y) < 8) continue;
      const isHorizontal = Math.abs(a.y - b.y) <= Math.abs(a.x - b.x);
      list.push({
        kind: "segment",
        segIndex: i,
        horizontalSegment: isHorizontal,
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
      });
    }
    return list;
  }, [activePoints, showHandles]);

  function startSegmentDrag(
    e: React.PointerEvent<HTMLButtonElement>,
    handle: (typeof handles)[number]
  ) {
    e.stopPropagation();
    e.preventDefault();
    const targetEl = e.currentTarget;
    try {
      targetEl.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer capture
    }

    const startFlow = screenToFlowPosition({ x: e.clientX, y: e.clientY });
    const snapshot = activePoints.map((p) => ({ ...p }));

    const onMove = (moveEvent: PointerEvent) => {
      const curFlow = screenToFlowPosition({
        x: moveEvent.clientX,
        y: moveEvent.clientY,
      });
      const dx = curFlow.x - startFlow.x;
      const dy = curFlow.y - startFlow.y;

      let updated: Waypoint[];
      if (handle.kind === "split") {
        const a = snapshot[0];
        const b = snapshot[1];
        if (!handle.horizontalSegment) {
          // Vertical straight line split into horizontal-jog detour
          const jogX = snap8(curFlow.x);
          const pad = Math.min(24, Math.abs(b.y - a.y) / 4);
          const dirY = b.y >= a.y ? 1 : -1;
          updated = [
            { ...a },
            { x: a.x, y: a.y + dirY * pad },
            { x: jogX, y: a.y + dirY * pad },
            { x: jogX, y: b.y - dirY * pad },
            { x: b.x, y: b.y - dirY * pad },
            { ...b },
          ];
        } else {
          // Horizontal straight line split into vertical-jog detour
          const jogY = snap8(curFlow.y);
          const pad = Math.min(24, Math.abs(b.x - a.x) / 4);
          const dirX = b.x >= a.x ? 1 : -1;
          updated = [
            { ...a },
            { x: a.x + dirX * pad, y: a.y },
            { x: a.x + dirX * pad, y: jogY },
            { x: b.x - dirX * pad, y: jogY },
            { x: b.x - dirX * pad, y: b.y },
            { ...b },
          ];
        }
      } else {
        updated = snapshot.map((p) => ({ ...p }));
        const idx = handle.segIndex;
        if (handle.horizontalSegment) {
          const nextY = snap8(snapshot[idx].y + dy);
          updated[idx].y = nextY;
          updated[idx + 1].y = nextY;
        } else {
          const nextX = snap8(snapshot[idx].x + dx);
          updated[idx].x = nextX;
          updated[idx + 1].x = nextX;
        }
      }

      dragPointsRef.current = updated;
      setDragPoints(updated);
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      try {
        if (targetEl.hasPointerCapture(e.pointerId)) {
          targetEl.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore if capture already released
      }
      const finalPts = dragPointsRef.current;
      dragPointsRef.current = null;
      setDragPoints(null);
      if (finalPts && edgeData?.onCommitWaypoints) {
        edgeData.onCommitWaypoints(id, finalPts);
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        style={{
          ...style,
          strokeWidth: selected ? 3.2 : style?.strokeWidth ?? 2.2,
        }}
        markerEnd={markerEnd}
      />

      {showHandles && handles.length > 0 && (
        <EdgeLabelRenderer>
          {handles.map((h) => (
            <button
              key={`${id}_h_${h.segIndex}`}
              type="button"
              onPointerDown={(e) => startSegmentDrag(e, h)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                edgeData?.onResetEdge?.(id);
              }}
              title="Drag to move wire segment · Double-click to auto-route"
              style={{
                position: "absolute",
                transform: `translate(-50%, -50%) translate(${h.x}px, ${h.y}px)`,
                pointerEvents: "all",
                cursor: h.horizontalSegment ? "ns-resize" : "ew-resize",
              }}
              className={`nodrag nopan flex h-4 w-4 items-center justify-center rounded-full border-2 shadow-sm transition hover:scale-125 ${
                edgeData?.hasCustomWaypoints
                  ? "border-amber-600 bg-amber-100"
                  : "border-teal-700 bg-white"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  edgeData?.hasCustomWaypoints ? "bg-amber-600" : "bg-teal-700"
                }`}
              />
            </button>
          ))}
        </EdgeLabelRenderer>
      )}
    </>
  );
});
