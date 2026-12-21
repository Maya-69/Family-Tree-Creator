import type { Edge, Node } from "@xyflow/react";
import type { KinshipLanguage } from "./kinship-i18n";
import {
  describePrimaryRelation,
  getDuplicateNameSet,
  isUnnamedNode,
  resolveDisplayTitle,
} from "./labels";
import {
  computeBilateralPartition,
  type BilateralSide,
} from "./lineage-partition";
import { normalizeName } from "./matcher";
import {
  assignTileGrid,
  CARD_HEIGHT,
  CARD_WIDTH,
  TILE_HEIGHT,
  TILE_WIDTH,
  tileToPersonPos,
  UNION_HUB_SIZE,
} from "./tile-grid";
import {
  buildCardObstacles,
  routePartnerEdge,
  routeUnionToChildEdge,
  type Waypoint,
} from "./tile-router";
import type { GraphState, PersonNode, UnionNode } from "./types";

const BRANCH_PALETTE = [
  "#0f766e", // teal
  "#1d4ed8", // cobalt
  "#b45309", // amber
  "#be123c", // rose
  "#6d28d9", // violet
  "#047857", // emerald
  "#0369a1", // sky
  "#c2410c", // terracotta
];

export const PERSON_CARD_WIDTH = CARD_WIDTH;
export const PERSON_CARD_HEIGHT = CARD_HEIGHT;
export const UNION_NODE_SIZE = UNION_HUB_SIZE;
export { TILE_HEIGHT, TILE_WIDTH };

export interface PersonFlowData extends Record<string, unknown> {
  person: PersonNode;
  resolvedName: string;
  isUnnamed: boolean;
  branchColor: string;
  lineageSide?: BilateralSide;
  generation: number;
  isMe: boolean;
  isHighlighted: boolean;
  isDimmed?: boolean;
  kinshipBadge?: string | null;
  duplicateHint?: string | null;
}

export interface UnionFlowData extends Record<string, unknown> {
  union: UnionNode;
  branchColor: string;
}

export interface GenerationFlowData extends Record<string, unknown> {
  generation: number;
  label: string;
  sublabel?: string;
  isMeLevel: boolean;
}

export interface LayoutResult {
  nodes: Node<PersonFlowData | UnionFlowData | GenerationFlowData>[];
  edges: Edge[];
  generations: Map<string, number>;
}

/**
 * Computes consistent generational ranks via bidirectional potential propagation:
 * - Spouses in a union share the exact same level (delta = 0).
 * - Siblings in the same union share the exact same level (delta = 0), even if parents are unknown.
 * - Parent -> Child increments level by +1 (and Child -> Parent decrements by -1).
 * Normalizes each component so the highest ancestor sits at level 0.
 */
export function assignGenerations(
  persons: PersonNode[],
  unions: UnionNode[]
): Map<string, number> {
  const relEdges = new Map<string, Array<{ to: string; delta: number }>>();
  for (const p of persons) relEdges.set(p.id, []);

  const addRel = (from: string, to: string, delta: number) => {
    relEdges.get(from)?.push({ to, delta });
  };

  for (const u of unions) {
    for (let i = 0; i < u.partnerIds.length; i++) {
      for (let j = i + 1; j < u.partnerIds.length; j++) {
        addRel(u.partnerIds[i], u.partnerIds[j], 0);
        addRel(u.partnerIds[j], u.partnerIds[i], 0);
      }
    }
    for (let i = 0; i < u.childIds.length; i++) {
      for (let j = i + 1; j < u.childIds.length; j++) {
        addRel(u.childIds[i], u.childIds[j], 0);
        addRel(u.childIds[j], u.childIds[i], 0);
      }
    }
    for (const pId of u.partnerIds) {
      for (const cId of u.childIds) {
        addRel(pId, cId, 1);
        addRel(cId, pId, -1);
      }
    }
  }

  const gen = new Map<string, number>();

  for (const person of persons) {
    if (gen.has(person.id)) continue;

    const compIds: string[] = [];
    const queue: string[] = [person.id];
    gen.set(person.id, 0);

    while (queue.length > 0) {
      const curr = queue.shift()!;
      compIds.push(curr);
      const currGen = gen.get(curr)!;
      for (const edge of relEdges.get(curr) ?? []) {
        if (!gen.has(edge.to)) {
          gen.set(edge.to, currGen + edge.delta);
          queue.push(edge.to);
        }
      }
    }

    // Shift component so its earliest ancestor starts at 0
    let minCompGen = Infinity;
    for (const id of compIds) {
      minCompGen = Math.min(minCompGen, gen.get(id) ?? 0);
    }
    if (Number.isFinite(minCompGen) && minCompGen !== 0) {
      for (const id of compIds) {
        gen.set(id, (gen.get(id) ?? 0) - minCompGen);
      }
    }
  }

  // Final topological sanity pass so children always sit strictly below parents even in complex DAGs
  const maxIter = Math.max(4, persons.length + 2);
  for (let iter = 0; iter < maxIter; iter++) {
    let changed = false;
    for (const u of unions) {
      if (u.partnerIds.length > 0) {
        let maxPartnerGen = 0;
        for (const pId of u.partnerIds) {
          maxPartnerGen = Math.max(maxPartnerGen, gen.get(pId) ?? 0);
        }
        for (const pId of u.partnerIds) {
          if ((gen.get(pId) ?? 0) < maxPartnerGen) {
            gen.set(pId, maxPartnerGen);
            changed = true;
          }
        }
        for (const cId of u.childIds) {
          if ((gen.get(cId) ?? 0) < maxPartnerGen + 1) {
            gen.set(cId, maxPartnerGen + 1);
            changed = true;
          }
        }
      } else if (u.childIds.length > 1) {
        let maxChildGen = 0;
        for (const cId of u.childIds) {
          maxChildGen = Math.max(maxChildGen, gen.get(cId) ?? 0);
        }
        for (const cId of u.childIds) {
          if ((gen.get(cId) ?? 0) < maxChildGen) {
            gen.set(cId, maxChildGen);
            changed = true;
          }
        }
      }
    }
    if (!changed) break;
  }

  return gen;
}

function assignBranchColors(
  persons: PersonNode[],
  unions: UnionNode[],
  generations: Map<string, number>
): Map<string, string> {
  const colorByPerson = new Map<string, string>();
  const childrenOfPerson = new Map<string, string[]>();
  const childToParents = new Map<string, string[]>();
  const partnersOfPerson = new Map<string, string[]>();

  for (const u of unions) {
    for (const pId of u.partnerIds) {
      const existingChildren = childrenOfPerson.get(pId) ?? [];
      existingChildren.push(...u.childIds);
      childrenOfPerson.set(pId, existingChildren);

      const peers = partnersOfPerson.get(pId) ?? [];
      for (const other of u.partnerIds) {
        if (other !== pId && !peers.includes(other)) peers.push(other);
      }
      partnersOfPerson.set(pId, peers);
    }
    for (const cId of u.childIds) {
      const existingParents = childToParents.get(cId) ?? [];
      existingParents.push(...u.partnerIds);
      childToParents.set(cId, existingParents);
    }
  }

  // Roots = persons with no recorded parents, sorted by generation then name
  const roots = persons
    .filter((p) => (childToParents.get(p.id)?.length ?? 0) === 0)
    .sort((a, b) => {
      const ga = generations.get(a.id) ?? 0;
      const gb = generations.get(b.id) ?? 0;
      if (ga !== gb) return ga - gb;
      return a.displayName.localeCompare(b.displayName);
    });

  let paletteIdx = 0;
  for (const root of roots) {
    if (colorByPerson.has(root.id)) continue;

    // If this root married into an already-colored lineage, inherit a distinct marriage/branch color or partner color
    const partnerColor = (partnersOfPerson.get(root.id) ?? [])
      .map((pid) => colorByPerson.get(pid))
      .find(Boolean);

    const color = partnerColor ?? BRANCH_PALETTE[paletteIdx % BRANCH_PALETTE.length];
    if (!partnerColor) paletteIdx++;

    const queue = [root.id];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (colorByPerson.has(curr)) continue;
      colorByPerson.set(curr, color);
      for (const partnerId of partnersOfPerson.get(curr) ?? []) {
        if (!colorByPerson.has(partnerId)) queue.push(partnerId);
      }
      for (const childId of childrenOfPerson.get(curr) ?? []) {
        if (!colorByPerson.has(childId)) queue.push(childId);
      }
    }
  }

  for (const p of persons) {
    if (!colorByPerson.has(p.id)) {
      colorByPerson.set(p.id, BRANCH_PALETTE[0]);
    }
  }

  return colorByPerson;
}

export interface LayoutOptions {
  personIdsFilter?: Set<string>;
  meId?: string | null;
  highlightedId?: string | null;
  dimmedIds?: Set<string>;
  kinshipLabels?: Map<string, string>;
  kinshipLang?: KinshipLanguage;
  /** When true (default), separate horizontal union tracks so parent wires don't overlap. */
  separateLines?: boolean;
  /** Optional anchor person ID to partition Dad's side (left/blue) vs Mom's side (right/rose). */
  bilateralAnchorId?: string | null;
  sidePriority?: Map<string, number>;
  comparePartners?: (aId: string, bId: string) => number;
  customColors?: Map<string, string>;
  lineageSides?: Map<string, BilateralSide>;
  nodePositionOverrides?: Record<string, { x: number; y: number }>;
  edgeWaypointOverrides?: Record<string, Waypoint[]>;
  canEditWires?: boolean;
  onCommitWaypoints?: (edgeId: string, waypoints: Waypoint[]) => void;
  onResetEdge?: (edgeId: string) => void;
}

/**
 * Game-style 2D Tile Grid layout with obstacle-avoiding corridor routing:
 * - Each node owns an exclusive integer tile `(col, row)` with guaranteed corridor gutters.
 * - Expanding horizontally (siblings/spouses) or vertically (children/grandparents)
 *   elastically shifts neighboring subtrees so cards never collide.
 * - Orthogonal wires travel strictly through inter-tile gutters around occupied boxes.
 */
export async function buildTreeLayout(
  graph: GraphState,
  options: LayoutOptions = {}
): Promise<LayoutResult> {
  const filter = options.personIdsFilter;
  const persons = filter
    ? graph.persons.filter((p) => filter.has(p.id))
    : graph.persons;
  const personSet = new Set(persons.map((p) => p.id));
  const personById = new Map(persons.map((p) => [p.id, p]));

  const unions = graph.unions
    .map((u) => ({
      ...u,
      partnerIds: u.partnerIds.filter((id) => personSet.has(id)),
      childIds: u.childIds.filter((id) => personSet.has(id)),
    }))
    .filter((u) => u.partnerIds.length > 0 || u.childIds.length > 0);

  const generations = assignGenerations(persons, unions);
  const partition = options.bilateralAnchorId
    ? computeBilateralPartition(graph, options.bilateralAnchorId)
    : null;
  const colors =
    options.customColors ??
    partition?.colors ??
    assignBranchColors(persons, unions, generations);
  const sidePriority = options.sidePriority ?? partition?.sidePriority;
  const lineageSides = options.lineageSides ?? partition?.sides;
  const comparePartners =
    options.comparePartners ??
    (sidePriority
      ? (aId: string, bId: string) =>
          (sidePriority.get(aId) ?? 0) - (sidePriority.get(bId) ?? 0)
      : undefined);
  const duplicateNames = getDuplicateNameSet(graph.persons);

  const { grid } = assignTileGrid(persons, unions, generations, {
    sidePriority,
    comparePartners,
  });

  const flowNodes: Node<PersonFlowData | UnionFlowData | GenerationFlowData>[] = [];
  const flowEdges: Edge[] = [];
  const personPos = new Map<string, { x: number; y: number }>();

  const nodeOverrides =
    options.nodePositionOverrides ?? graph.layoutOverrides?.nodes;
  const edgeOverrides =
    options.edgeWaypointOverrides ?? graph.layoutOverrides?.edges;

  let minGridCol = 0;
  let maxGridCol = 0;

  for (const entry of grid.allEntries()) {
    minGridCol = Math.min(minGridCol, entry.col);
    maxGridCol = Math.max(maxGridCol, entry.col);

    const basePos = tileToPersonPos(entry.col, entry.row);
    const override = nodeOverrides?.[entry.personId];
    const pos = override ?? basePos;
    personPos.set(entry.personId, pos);

    const person = personById.get(entry.personId)!;
    const isUnnamed = isUnnamedNode(person);
    const resolvedName = resolveDisplayTitle(
      graph,
      person,
      options.kinshipLang ?? "en"
    );
    const isDuplicateName =
      !isUnnamed && duplicateNames.has(normalizeName(person.displayName));
    const duplicateHint = isDuplicateName
      ? describePrimaryRelation(graph, person)
      : null;

    flowNodes.push({
      id: person.id,
      type: "personNode",
      position: pos,
      data: {
        person,
        resolvedName,
        isUnnamed,
        branchColor: colors.get(person.id) ?? BRANCH_PALETTE[0],
        lineageSide: lineageSides?.get(person.id),
        generation: entry.row,
        isMe: options.meId === person.id,
        isHighlighted: options.highlightedId === person.id,
        isDimmed: options.dimmedIds ? options.dimmedIds.has(person.id) : false,
        kinshipBadge: options.kinshipLabels?.get(person.id) ?? null,
        duplicateHint,
      },
    });
  }

  const obstacles = buildCardObstacles(personPos);
  const verticalUsage = new Map<number, number>();
  const rowLaneCount = new Map<number, number>();
  const separateLines = options.separateLines ?? true;
  let partnerLaneCounter = 0;

  // Compute UnionNode positions first, then route partner & child wires cleanly around cards
  const unionLayouts: Array<{
    union: UnionNode;
    pos: { x: number; y: number };
    row: number;
    color: string;
    partnerSide?: { leftPerson: string; rightPerson: string };
    soloParentId?: string;
  }> = [];

  for (const u of unions) {
    const primaryPartner = u.partnerIds[0];
    const unionColor =
      (primaryPartner && colors.get(primaryPartner)) ?? BRANCH_PALETTE[0];

    let ux = 0;
    let uy = 0;
    let row = 0;

    if (u.partnerIds.length >= 2) {
      const p1 = u.partnerIds[0];
      const p2 = u.partnerIds[1];
      const pos1 = personPos.get(p1);
      const pos2 = personPos.get(p2);

      if (pos1 && pos2) {
        const leftPerson = pos1.x <= pos2.x ? p1 : p2;
        const rightPerson = pos1.x <= pos2.x ? p2 : p1;
        const leftPos = personPos.get(leftPerson)!;
        const rightPos = personPos.get(rightPerson)!;
        row =
          grid.getCoord(leftPerson)?.row ??
          generations.get(leftPerson) ??
          0;

        const leftCoord = grid.getCoord(leftPerson);
        const rightCoord = grid.getCoord(rightPerson);
        const pixelGap = rightPos.x - (leftPos.x + PERSON_CARD_WIDTH);
        const adjacentTiles =
          leftCoord &&
          rightCoord &&
          leftCoord.row === rightCoord.row &&
          rightCoord.col - leftCoord.col === 1;
        const customPairNearby =
          Boolean(nodeOverrides?.[leftPerson] || nodeOverrides?.[rightPerson]) &&
          Math.abs(leftPos.y - rightPos.y) <= PERSON_CARD_HEIGHT &&
          pixelGap >= 16 &&
          pixelGap <= 260;

        if (nodeOverrides?.[u.id]) {
          ux = nodeOverrides[u.id].x;
          uy = nodeOverrides[u.id].y;
        } else if (adjacentTiles || customPairNearby) {
          ux =
            (leftPos.x + PERSON_CARD_WIDTH + rightPos.x) / 2 -
            UNION_NODE_SIZE / 2;
          uy =
            (leftPos.y + rightPos.y) / 2 +
            PERSON_CARD_HEIGHT / 2 -
            UNION_NODE_SIZE / 2;
        } else {
          // Place hub cleanly in the corridor right beside the right-side partner card
          ux = rightPos.x - 32 - UNION_NODE_SIZE / 2;
          uy =
            (leftPos.y + rightPos.y) / 2 +
            PERSON_CARD_HEIGHT / 2 -
            UNION_NODE_SIZE / 2;
        }

        unionLayouts.push({
          union: u,
          pos: { x: ux, y: uy },
          row,
          color: unionColor,
          partnerSide: { leftPerson, rightPerson },
        });
      }
    } else if (u.partnerIds.length === 1) {
      const p1 = u.partnerIds[0];
      const pos1 = personPos.get(p1);
      if (pos1) {
        row = grid.getCoord(p1)?.row ?? generations.get(p1) ?? 0;
        ux = pos1.x + PERSON_CARD_WIDTH / 2 - UNION_NODE_SIZE / 2;
        uy = pos1.y + PERSON_CARD_HEIGHT + 22;

        unionLayouts.push({
          union: u,
          pos: { x: ux, y: uy },
          row,
          color: unionColor,
          soloParentId: p1,
        });
      }
    } else if (u.childIds.length > 0) {
      const childPositions = u.childIds
        .map((cid) => personPos.get(cid))
        .filter((pos): pos is { x: number; y: number } => Boolean(pos));
      if (childPositions.length > 0) {
        const avgX =
          childPositions.reduce((s, p) => s + p.x + PERSON_CARD_WIDTH / 2, 0) /
          childPositions.length;
        const minY = Math.min(...childPositions.map((p) => p.y));
        const minChildRow = Math.min(
          ...u.childIds.map(
            (cid) => grid.getCoord(cid)?.row ?? generations.get(cid) ?? 0
          )
        );
        row = Math.max(0, minChildRow - 1);
        ux = avgX - UNION_NODE_SIZE / 2;
        uy = minY - 46;

        unionLayouts.push({
          union: u,
          pos: { x: ux, y: uy },
          row,
          color: unionColor,
        });
      }
    }
  }

  const rowTotalUnions = new Map<number, number>();
  for (const ul of unionLayouts) {
    if (ul.union.childIds.length > 0) {
      rowTotalUnions.set(ul.row, (rowTotalUnions.get(ul.row) ?? 0) + 1);
    }
  }

  for (const ul of unionLayouts) {
    const { union: u, pos: uPos, row: unionRow, color: unionColor } = ul;

    flowNodes.push({
      id: u.id,
      type: "unionNode",
      position: uPos,
      draggable: false,
      data: {
        union: u,
        branchColor: unionColor,
      },
    });

    if (ul.partnerSide) {
      const { leftPerson, rightPerson } = ul.partnerSide;
      const leftEdgeId = `e_${leftPerson}_${u.id}`;
      const rightEdgeId = `e_${rightPerson}_${u.id}`;

      const leftWaypoints =
        edgeOverrides?.[leftEdgeId] ??
        routePartnerEdge(
          leftPerson,
          personPos.get(leftPerson)!,
          uPos,
          "right",
          obstacles,
          partnerLaneCounter++
        );
      const rightWaypoints =
        edgeOverrides?.[rightEdgeId] ??
        routePartnerEdge(
          rightPerson,
          personPos.get(rightPerson)!,
          uPos,
          "left",
          obstacles,
          partnerLaneCounter++
        );

      flowEdges.push({
        id: leftEdgeId,
        source: leftPerson,
        sourceHandle: "right",
        target: u.id,
        targetHandle: "left",
        type: "tile",
        data: {
          waypoints: leftWaypoints,
          hasCustomWaypoints: Boolean(edgeOverrides?.[leftEdgeId]),
          canEditWires: options.canEditWires,
          onCommitWaypoints: options.onCommitWaypoints,
          onResetEdge: options.onResetEdge,
        },
        style: { stroke: unionColor, strokeWidth: 2.5 },
      });

      flowEdges.push({
        id: rightEdgeId,
        source: rightPerson,
        sourceHandle: "left",
        target: u.id,
        targetHandle: "right",
        type: "tile",
        data: {
          waypoints: rightWaypoints,
          hasCustomWaypoints: Boolean(edgeOverrides?.[rightEdgeId]),
          canEditWires: options.canEditWires,
          onCommitWaypoints: options.onCommitWaypoints,
          onResetEdge: options.onResetEdge,
        },
        style: { stroke: unionColor, strokeWidth: 2.5 },
      });
    } else if (ul.soloParentId) {
      const p1 = ul.soloParentId;
      const soloEdgeId = `e_${p1}_${u.id}`;
      const waypoints =
        edgeOverrides?.[soloEdgeId] ??
        routePartnerEdge(
          p1,
          personPos.get(p1)!,
          uPos,
          "bottom",
          obstacles,
          partnerLaneCounter++
        );
      flowEdges.push({
        id: soloEdgeId,
        source: p1,
        sourceHandle: "bottom",
        target: u.id,
        targetHandle: "top",
        type: "tile",
        data: {
          waypoints,
          hasCustomWaypoints: Boolean(edgeOverrides?.[soloEdgeId]),
          canEditWires: options.canEditWires,
          onCommitWaypoints: options.onCommitWaypoints,
          onResetEdge: options.onResetEdge,
        },
        style: { stroke: unionColor, strokeWidth: 2.2 },
      });
    }

    // Route parent union -> each child cleanly through empty corridors
    const unionLane =
      u.childIds.length > 0 ? rowLaneCount.get(unionRow) ?? 0 : 0;
    if (u.childIds.length > 0) {
      rowLaneCount.set(unionRow, unionLane + 1);
    }
    const totalRowTracks = rowTotalUnions.get(unionRow) ?? 1;
    for (const cId of u.childIds) {
      const cPos = personPos.get(cId);
      if (!cPos) continue;
      const cRow = grid.getCoord(cId)?.row ?? generations.get(cId) ?? unionRow + 1;
      const edgeId = `e_${u.id}_${cId}`;
      const waypoints =
        edgeOverrides?.[edgeId] ??
        routeUnionToChildEdge(
          uPos,
          cId,
          cPos,
          unionRow,
          cRow,
          obstacles,
          minGridCol,
          maxGridCol,
          unionLane,
          verticalUsage,
          separateLines,
          totalRowTracks
        );

      flowEdges.push({
        id: edgeId,
        source: u.id,
        sourceHandle: "bottom",
        target: cId,
        targetHandle: "top",
        type: "tile",
        data: {
          waypoints,
          hasCustomWaypoints: Boolean(edgeOverrides?.[edgeId]),
          canEditWires: options.canEditWires,
          onCommitWaypoints: options.onCommitWaypoints,
          onResetEdge: options.onResetEdge,
        },
        style: { stroke: colors.get(cId) ?? unionColor, strokeWidth: 2.2 },
      });
    }
  }

  // Emit subtle Generation Level indicators along the left margin
  if (personPos.size > 0) {
    let minX = Infinity;
    const uniqueGens = new Set<number>();
    for (const [pid, pos] of personPos.entries()) {
      minX = Math.min(minX, pos.x);
      uniqueGens.add(generations.get(pid) ?? 0);
    }
    const meGen = options.meId ? generations.get(options.meId) ?? null : null;
    const sortedGens = Array.from(uniqueGens).sort((a, b) => a - b);

    for (const g of sortedGens) {
      const diff = meGen !== null ? g - meGen : null;
      const sublabel =
        diff === null
          ? undefined
          : diff === 0
            ? "Your Level"
            : diff < 0
              ? `${Math.abs(diff)} Level${Math.abs(diff) > 1 ? "s" : ""} Up`
              : `${diff} Level${diff > 1 ? "s" : ""} Down`;

      flowNodes.push({
        id: `gen_label_${g}`,
        type: "generationNode",
        position: { x: minX - 150, y: g * TILE_HEIGHT + 70 },
        selectable: false,
        draggable: false,
        focusable: false,
        data: {
          generation: g,
          label: `Gen ${g + 1}`,
          sublabel,
          isMeLevel: diff === 0,
        },
      });
    }
  }

  return { nodes: flowNodes, edges: flowEdges, generations };
}

export interface ViewportConfig {
  translateExtent: [[number, number], [number, number]];
  minZoom: number;
  maxZoom: number;
}

/**
 * Computes comfortable pan boundaries and floor zoom around laid-out nodes so
 * users can never accidentally scroll the family tree off-screen.
 */
export function computeViewportConfig(
  nodes: Array<{
    type?: string;
    position: { x: number; y: number };
  }>
): ViewportConfig {
  if (nodes.length === 0) {
    return {
      translateExtent: [
        [-400, -300],
        [1200, 900],
      ],
      minZoom: 0.35,
      maxZoom: 1.8,
    };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const n of nodes) {
    const w =
      n.type === "personNode"
        ? PERSON_CARD_WIDTH
        : n.type === "unionNode"
          ? UNION_NODE_SIZE
          : 120;
    const h =
      n.type === "personNode"
        ? PERSON_CARD_HEIGHT
        : n.type === "unionNode"
          ? UNION_NODE_SIZE
          : 44;

    minX = Math.min(minX, n.position.x);
    minY = Math.min(minY, n.position.y);
    maxX = Math.max(maxX, n.position.x + w);
    maxY = Math.max(maxY, n.position.y + h);
  }

  const rawW = Math.max(1, maxX - minX);
  const rawH = Math.max(1, maxY - minY);
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  const padX = 280;
  const padY = 220;
  const halfExtentW = Math.max(rawW / 2 + padX, 760);
  const halfExtentH = Math.max(rawH / 2 + padY, 480);

  const minZoom = Number(
    Math.max(0.15, Math.min(0.35, 900 / Math.max(rawW, rawH))).toFixed(2)
  );

  return {
    translateExtent: [
      [Math.round(centerX - halfExtentW), Math.round(centerY - halfExtentH)],
      [Math.round(centerX + halfExtentW), Math.round(centerY + halfExtentH)],
    ],
    minZoom,
    maxZoom: 1.8,
  };
}
