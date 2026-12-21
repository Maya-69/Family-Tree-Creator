import {
  CARD_HEIGHT,
  CARD_WIDTH,
  TILE_HEIGHT,
  TILE_WIDTH,
  UNION_HUB_SIZE,
} from "./tile-grid";

export interface Waypoint {
  x: number;
  y: number;
}

export interface ObstacleBox {
  id: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const BOX_CLEARANCE = 6;

export function buildCardObstacles(
  personPos: Map<string, { x: number; y: number }>
): ObstacleBox[] {
  const boxes: ObstacleBox[] = [];
  for (const [id, pos] of personPos.entries()) {
    boxes.push({
      id,
      left: pos.x - BOX_CLEARANCE,
      right: pos.x + CARD_WIDTH + BOX_CLEARANCE,
      top: pos.y - BOX_CLEARANCE,
      bottom: pos.y + CARD_HEIGHT + BOX_CLEARANCE,
    });
  }
  return boxes;
}

export function segmentHitsBox(
  p1: Waypoint,
  p2: Waypoint,
  box: ObstacleBox
): boolean {
  const minX = Math.min(p1.x, p2.x);
  const maxX = Math.max(p1.x, p2.x);
  const minY = Math.min(p1.y, p2.y);
  const maxY = Math.max(p1.y, p2.y);

  // Axis-aligned bounding overlap (strict interior intersection so touching edge <= does not count)
  return (
    maxX > box.left &&
    minX < box.right &&
    maxY > box.top &&
    minY < box.bottom
  );
}

export function pathHitsAnyBox(
  waypoints: Waypoint[],
  boxes: ObstacleBox[],
  ignoredIds: Set<string> = new Set()
): boolean {
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    for (const box of boxes) {
      if (ignoredIds.has(box.id)) continue;
      if (segmentHitsBox(a, b, box)) return true;
    }
  }
  return false;
}

/**
 * Routes a horizontal partner <-> union wire. If partners are adjacent, uses a direct
 * horizontal stem; if separated across another spouse card, hops cleanly over the row gutter.
 */
export function routePartnerEdge(
  personId: string,
  personPos: { x: number; y: number },
  unionPos: { x: number; y: number },
  handleSide: "left" | "right" | "bottom",
  obstacles: ObstacleBox[],
  laneIdx = 0
): Waypoint[] {
  const uxLeft = unionPos.x;
  const uxRight = unionPos.x + UNION_HUB_SIZE;
  const uMidX = unionPos.x + UNION_HUB_SIZE / 2;
  const uMidY = unionPos.y + UNION_HUB_SIZE / 2;

  if (handleSide === "bottom") {
    const sx = personPos.x + CARD_WIDTH / 2;
    const sy = personPos.y + CARD_HEIGHT;
    return [
      { x: sx, y: sy },
      { x: uMidX, y: unionPos.y },
    ];
  }

  const sy = personPos.y + CARD_HEIGHT / 2;
  const sx = handleSide === "right" ? personPos.x + CARD_WIDTH : personPos.x;
  const tx = sx <= uMidX ? uxLeft : uxRight;
  const midX = Math.round((sx + tx) / 2);
  const direct: Waypoint[] =
    Math.abs(sy - uMidY) <= 4
      ? [
          { x: sx, y: sy },
          { x: tx, y: uMidY },
        ]
      : [
          { x: sx, y: sy },
          { x: midX, y: sy },
          { x: midX, y: uMidY },
          { x: tx, y: uMidY },
        ];

  if (!pathHitsAnyBox(direct, obstacles, new Set([personId]))) {
    return direct;
  }

  // Hop cleanly via the top horizontal corridor of this row so wires never slice intermediate cards
  const gutterStep = (laneIdx % 3) * 6;
  const safeTopY = personPos.y - 22 - gutterStep;
  const exitOffset = handleSide === "right" ? 12 : -12;
  const enterOffset = tx === uxLeft ? -12 : 12;

  return [
    { x: sx, y: sy },
    { x: sx + exitOffset, y: sy },
    { x: sx + exitOffset, y: safeTopY },
    { x: tx + enterOffset, y: safeTopY },
    { x: tx + enterOffset, y: uMidY },
    { x: tx, y: uMidY },
  ];
}

/**
 * Routes a union -> child orthogonal edge strictly through obstacle-free
 * tile corridor gutters around every occupied person card.
 */
export function routeUnionToChildEdge(
  unionPos: { x: number; y: number },
  childId: string,
  childPos: { x: number; y: number },
  unionRow: number,
  childRow: number,
  obstacles: ObstacleBox[],
  minGridCol: number,
  maxGridCol: number,
  laneIdx: number,
  verticalUsage: Map<number, number>,
  separateLines = true,
  totalRowTracks = 1
): Waypoint[] {
  const sx = unionPos.x + UNION_HUB_SIZE / 2;
  const sy = unionPos.y + UNION_HUB_SIZE;
  const tx = childPos.x + CARD_WIDTH / 2;
  const ty = childPos.y;

  const ignored = new Set<string>([childId]);
  // Compact unknown-parent sibling hub positioned just above its children
  if (ty > sy && ty - sy <= 48 && Math.abs(childRow - unionRow) <= 1) {
    const midSibY = sy + Math.round((ty - sy) / 2) + ((laneIdx % 3) - 1) * 5;
    const siblingBus: Waypoint[] =
      Math.abs(sx - tx) < 1
        ? [
            { x: sx, y: sy },
            { x: tx, y: ty },
          ]
        : [
            { x: sx, y: sy },
            { x: sx, y: midSibY },
            { x: tx, y: midSibY },
            { x: tx, y: ty },
          ];
    if (!pathHitsAnyBox(siblingBus, obstacles, ignored)) {
      return siblingBus;
    }
  }

  // Solo-parent union ends at unionRow*224 + 180; next row cards start at +276 -> [194..262] gives generous separated tracks
  const minTrackY = Math.max(sy + 12, unionRow * TILE_HEIGHT + 194);
  const maxTrackY = Math.max(minTrackY, (unionRow + 1) * TILE_HEIGHT + 40); // 12px above next-row card top (+52)
  const availSpan = maxTrackY - minTrackY;
  const effectiveTracks = Math.max(1, totalRowTracks, laneIdx + 1);
  const dynamicStep =
    effectiveTracks <= 1
      ? 0
      : effectiveTracks <= 4
        ? Math.min(24, availSpan / (effectiveTracks - 1))
        : Math.max(6, availSpan / (effectiveTracks - 1));
  const desiredY = separateLines
    ? minTrackY + laneIdx * dynamicStep
    : unionRow * TILE_HEIGHT + 224;
  const exitY = Math.min(maxTrackY, Math.max(sy + 12, desiredY));

  // Fast 1-generation orthogonal bus route
  if (childRow === unionRow + 1 || (ty > sy && Math.abs(childRow - unionRow) <= 1)) {
    const simpleBus: Waypoint[] =
      Math.abs(sx - tx) < 1
        ? [
            { x: sx, y: sy },
            { x: tx, y: ty },
          ]
        : [
            { x: sx, y: sy },
            { x: sx, y: exitY },
            { x: tx, y: exitY },
            { x: tx, y: ty },
          ];
    if (!pathHitsAnyBox(simpleBus, obstacles, ignored)) {
      return simpleBus;
    }
  }

  // Multi-generation or obstructed route: weave along vertical tile boundary corridor cx
  const entrySpread = Math.min(20, Math.max(1, laneIdx + 1) * 4);
  const entryWave = laneIdx === 0 ? 0 : (laneIdx % 2 === 1 ? -1 : 1) * Math.ceil(laneIdx / 2);
  const entryOffset = separateLines
    ? Math.max(-20, Math.min(20, entryWave * Math.max(4, Math.round(entrySpread / Math.max(1, Math.ceil(laneIdx / 2))))))
    : 0;
  const entryY = Math.min(ty - 12, childRow * TILE_HEIGHT + 24 + entryOffset);

  // Build candidate vertical column-boundary X corridors sorted by shortest detour
  const candidateCols: number[] = [];
  for (let c = minGridCol; c <= maxGridCol + 1; c++) {
    candidateCols.push(c);
  }
  candidateCols.sort((a, b) => {
    const xa = a * TILE_WIDTH;
    const xb = b * TILE_WIDTH;
    const da = Math.abs(sx - xa) + Math.abs(xa - tx);
    const db = Math.abs(sx - xb) + Math.abs(xb - tx);
    return da - db;
  });

  for (const colBoundary of candidateCols) {
    const usedCount = verticalUsage.get(colBoundary) ?? 0;
    // Alternating non-wrapping offsets inside the 64px tile gap ([-24px .. +24px])
    const vStep = usedCount === 0 ? 0 : (usedCount % 2 === 1 ? -1 : 1) * Math.ceil(usedCount / 2);
    const vOffset = separateLines
      ? Math.max(-24, Math.min(24, vStep * 7))
      : 0;
    const cx = colBoundary * TILE_WIDTH + vOffset;

    const routed: Waypoint[] = [
      { x: sx, y: sy },
      { x: sx, y: exitY },
      { x: cx, y: exitY },
      { x: cx, y: entryY },
      { x: tx, y: entryY },
      { x: tx, y: ty },
    ];

    if (!pathHitsAnyBox(routed, obstacles, ignored)) {
      verticalUsage.set(colBoundary, usedCount + 1);
      return routed;
    }
  }

  // Fallback outer perimeter corridor strictly outside all cards
  const outerX = (maxGridCol + 1) * TILE_WIDTH;
  return [
    { x: sx, y: sy },
    { x: sx, y: exitY },
    { x: outerX, y: exitY },
    { x: outerX, y: entryY },
    { x: tx, y: entryY },
    { x: tx, y: ty },
  ];
}

/**
 * Converts orthogonal waypoints into a crisp rounded-corner SVG path string.
 */
export function buildRoundedOrthogonalPath(
  points: Waypoint[],
  radius = 10
): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  // Remove zero-length or collinear intermediate points cleanly
  const clean: Waypoint[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const prev = clean[clean.length - 1];
    const curr = points[i];
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) < 0.5) continue;
    clean.push(curr);
  }
  if (clean.length === 1) return `M ${clean[0].x} ${clean[0].y}`;
  if (clean.length === 2) {
    return `M ${clean[0].x} ${clean[0].y} L ${clean[1].x} ${clean[1].y}`;
  }

  let d = `M ${clean[0].x} ${clean[0].y}`;
  for (let i = 1; i < clean.length - 1; i++) {
    const p0 = clean[i - 1];
    const p1 = clean[i];
    const p2 = clean[i + 1];

    const dx1 = p1.x - p0.x;
    const dy1 = p1.y - p0.y;
    const dx2 = p2.x - p1.x;
    const dy2 = p2.y - p1.y;
    const len1 = Math.hypot(dx1, dy1);
    const len2 = Math.hypot(dx2, dy2);

    if (len1 < 0.5 || len2 < 0.5) {
      d += ` L ${p1.x} ${p1.y}`;
      continue;
    }

    const r = Math.min(radius, len1 / 2, len2 / 2);
    const beforeX = p1.x - (dx1 / len1) * r;
    const beforeY = p1.y - (dy1 / len1) * r;
    const afterX = p1.x + (dx2 / len2) * r;
    const afterY = p1.y + (dy2 / len2) * r;

    d += ` L ${beforeX} ${beforeY} Q ${p1.x} ${p1.y} ${afterX} ${afterY}`;
  }

  const last = clean[clean.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}
