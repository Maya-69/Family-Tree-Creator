"use client";

import { memo } from "react";
import { BaseEdge, getSmoothStepPath, type EdgeProps } from "@xyflow/react";
import {
  buildRoundedOrthogonalPath,
  type Waypoint,
} from "@/lib/graph/tile-router";

export interface TileEdgeData extends Record<string, unknown> {
  waypoints?: Waypoint[];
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
  markerEnd,
}: EdgeProps) {
  const edgeData = data as TileEdgeData | undefined;
  const waypoints = edgeData?.waypoints;

  let path: string;
  if (waypoints && waypoints.length >= 2) {
    // Keep actual handle endpoints snapped cleanly to sourceX/sourceY & targetX/targetY
    const adjusted: Waypoint[] = [
      { x: sourceX, y: sourceY },
      ...waypoints.slice(1, -1),
      { x: targetX, y: targetY },
    ];
    path = buildRoundedOrthogonalPath(adjusted, 10);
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

  return <BaseEdge id={id} path={path} style={style} markerEnd={markerEnd} />;
});
