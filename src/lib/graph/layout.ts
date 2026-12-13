import type { Edge, Node } from "@xyflow/react";
import type { KinshipLanguage } from "./kinship-i18n";
import {
  describePrimaryRelation,
  getDuplicateNameSet,
  isUnnamedNode,
  resolveDisplayTitle,
} from "./labels";
import { normalizeName } from "./matcher";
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

export const PERSON_CARD_WIDTH = 196;
export const PERSON_CARD_HEIGHT = 88;
export const UNION_NODE_SIZE = 18;
const SPOUSE_GAP = 54;
const SIBLING_GAP = 42;
const GENERATION_ROW_HEIGHT = 188;

export interface PersonFlowData extends Record<string, unknown> {
  person: PersonNode;
  resolvedName: string;
  isUnnamed: boolean;
  branchColor: string;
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

interface HouseholdBlock {
  id: string;
  gen: number;
  personIds: string[]; // ordered left-to-right on the row
  unions: UnionNode[]; // marriage unions connecting adjacent partners in personIds
  width: number;
}

export interface LayoutOptions {
  personIdsFilter?: Set<string>;
  meId?: string | null;
  highlightedId?: string | null;
  dimmedIds?: Set<string>;
  kinshipLabels?: Map<string, string>;
  kinshipLang?: KinshipLanguage;
}

/**
 * Deterministic top-to-bottom family tree layout:
 * - Generations occupy strict horizontal tiers (y = gen * GENERATION_ROW_HEIGHT).
 * - Spouses sit side-by-side connected by a horizontal marriage bar (`--●--`).
 * - Children sit directly beneath their parents' union node, centered under the couple.
 * - Collision sweep guarantees zero overlapping cards in every generation.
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
  const colors = assignBranchColors(persons, unions, generations);
  const duplicateNames = getDuplicateNameSet(graph.persons);

  const hasParents = new Set<string>();
  for (const u of unions) {
    if (u.partnerIds.length > 0) {
      for (const cId of u.childIds) hasParents.add(cId);
    }
  }

  // Group persons in the same generation who share a union into horizontal HouseholdBlocks
  const personToBlockId = new Map<string, string>();
  const blocks = new Map<string, HouseholdBlock>();

  // Build adjacency of partner pairs within the same generation
  const partnerAdj = new Map<string, Set<string>>();
  for (const p of persons) partnerAdj.set(p.id, new Set());
  for (const u of unions) {
    if (u.partnerIds.length >= 2) {
      for (let i = 0; i < u.partnerIds.length; i++) {
        for (let j = i + 1; j < u.partnerIds.length; j++) {
          partnerAdj.get(u.partnerIds[i])?.add(u.partnerIds[j]);
          partnerAdj.get(u.partnerIds[j])?.add(u.partnerIds[i]);
        }
      }
    }
  }

  const visited = new Set<string>();
  for (const p of persons) {
    if (visited.has(p.id)) continue;
    const component: string[] = [];
    const queue = [p.id];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (visited.has(curr)) continue;
      visited.add(curr);
      component.push(curr);
      for (const peer of partnerAdj.get(curr) ?? []) {
        if (!visited.has(peer)) queue.push(peer);
      }
    }

    // Order couple/remarriage members cleanly: if a hub person has >=2 partners, place hub in the center
    if (component.length >= 3) {
      const hub = component.reduce((best, id) =>
        (partnerAdj.get(id)?.size ?? 0) > (partnerAdj.get(best)?.size ?? 0)
          ? id
          : best
      );
      const others = component.filter((id) => id !== hub).sort((a, b) => {
        const ya = personById.get(a)?.birthYear ?? 9999;
        const yb = personById.get(b)?.birthYear ?? 9999;
        return ya !== yb
          ? ya - yb
          : (personById.get(a)?.displayName ?? "").localeCompare(
              personById.get(b)?.displayName ?? ""
            );
      });
      const leftHalf = others.slice(0, Math.ceil(others.length / 2));
      const rightHalf = others.slice(Math.ceil(others.length / 2));
      component.splice(0, component.length, ...leftHalf, hub, ...rightHalf);
    } else {
      component.sort((a, b) => {
        const aBlood = hasParents.has(a) ? 0 : 1;
        const bBlood = hasParents.has(b) ? 0 : 1;
        if (aBlood !== bBlood) return aBlood - bBlood;
        const ya = personById.get(a)?.birthYear ?? 9999;
        const yb = personById.get(b)?.birthYear ?? 9999;
        if (ya !== yb) return ya - yb;
        return (personById.get(a)?.displayName ?? "").localeCompare(
          personById.get(b)?.displayName ?? ""
        );
      });
    }

    const blockId = `blk_${component[0]}`;
    const gen = generations.get(component[0]) ?? 0;
    const blockUnions = unions.filter((u) =>
      u.partnerIds.some((pid) => component.includes(pid))
    );
    const width =
      component.length * PERSON_CARD_WIDTH +
      Math.max(0, component.length - 1) * SPOUSE_GAP;

    for (const pid of component) personToBlockId.set(pid, blockId);
    blocks.set(blockId, {
      id: blockId,
      gen,
      personIds: component,
      unions: blockUnions,
      width,
    });
  }

  // Build parentBlock -> childBlocks DAG edges
  const childBlocksOfBlock = new Map<string, string[]>();
  const parentBlocksOfBlock = new Map<string, string[]>();
  for (const bId of blocks.keys()) {
    childBlocksOfBlock.set(bId, []);
    parentBlocksOfBlock.set(bId, []);
  }

  for (const u of unions) {
    const pBlockId = u.partnerIds[0] ? personToBlockId.get(u.partnerIds[0]) : undefined;
    if (!pBlockId) continue;
    for (const cId of u.childIds) {
      const cBlockId = personToBlockId.get(cId);
      if (!cBlockId || cBlockId === pBlockId) continue;
      const cList: string[] = childBlocksOfBlock.get(pBlockId) ?? [];
      if (!cList.includes(cBlockId)) cList.push(cBlockId);
      const pList: string[] = parentBlocksOfBlock.get(cBlockId) ?? [];
      if (!pList.includes(pBlockId)) pList.push(pBlockId);
    }
  }

  // Compute subtree widths recursively (memoized, cycle-safe)
  const subtreeWidth = new Map<string, number>();
  const computing = new Set<string>();

  function getSubtreeWidth(blockId: string): number {
    if (subtreeWidth.has(blockId)) return subtreeWidth.get(blockId)!;
    const blk = blocks.get(blockId)!;
    if (computing.has(blockId)) return blk.width;
    computing.add(blockId);

    const children = childBlocksOfBlock.get(blockId) ?? [];
    if (children.length === 0) {
      subtreeWidth.set(blockId, blk.width);
      computing.delete(blockId);
      return blk.width;
    }

    const totalChildrenWidth =
      children.reduce((acc, cId) => acc + getSubtreeWidth(cId), 0) +
      Math.max(0, children.length - 1) * SIBLING_GAP;

    const result = Math.max(blk.width, totalChildrenWidth);
    subtreeWidth.set(blockId, result);
    computing.delete(blockId);
    return result;
  }

  for (const bId of blocks.keys()) {
    getSubtreeWidth(bId);
  }

  // Place tree recursively top-down starting from root blocks
  const blockX = new Map<string, number>();
  const placedBlocks = new Set<string>();

  const rootBlocks = Array.from(blocks.values())
    .filter((b) => (parentBlocksOfBlock.get(b.id)?.length ?? 0) === 0)
    .sort((a, b) => a.gen - b.gen || a.id.localeCompare(b.id));

  function placeSubtree(blockId: string, leftX: number): void {
    if (placedBlocks.has(blockId)) return;
    placedBlocks.add(blockId);

    const blk = blocks.get(blockId)!;
    const subW = subtreeWidth.get(blockId) ?? blk.width;
    const unplacedChildren = (childBlocksOfBlock.get(blockId) ?? []).filter(
      (cId) => !placedBlocks.has(cId)
    );

    if (unplacedChildren.length === 0) {
      blockX.set(blockId, leftX + (subW - blk.width) / 2);
      return;
    }

    const childrenTotalW =
      unplacedChildren.reduce((acc, cId) => acc + (subtreeWidth.get(cId) ?? 0), 0) +
      Math.max(0, unplacedChildren.length - 1) * SIBLING_GAP;

    let cursorX = leftX + Math.max(0, (subW - childrenTotalW) / 2);
    const childCenters: number[] = [];

    for (const cId of unplacedChildren) {
      const cw = subtreeWidth.get(cId) ?? blocks.get(cId)!.width;
      placeSubtree(cId, cursorX);
      const cx = blockX.get(cId) ?? cursorX;
      childCenters.push(cx + blocks.get(cId)!.width / 2);
      cursorX += cw + SIBLING_GAP;
    }

    const minCenter = Math.min(...childCenters);
    const maxCenter = Math.max(...childCenters);
    const center = (minCenter + maxCenter) / 2;
    blockX.set(blockId, center - blk.width / 2);
  }

  let rootCursor = 0;
  for (const rb of rootBlocks) {
    if (placedBlocks.has(rb.id)) continue;
    const sw = subtreeWidth.get(rb.id) ?? rb.width;
    placeSubtree(rb.id, rootCursor);
    rootCursor += sw + SIBLING_GAP * 1.5;
  }

  // Place any remaining unplaced blocks (e.g. sibling-only unknown unions)
  for (const blk of blocks.values()) {
    if (!placedBlocks.has(blk.id)) {
      placeSubtree(blk.id, rootCursor);
      rootCursor += (subtreeWidth.get(blk.id) ?? blk.width) + SIBLING_GAP;
    }
  }

  // Per-generation overlap resolution sweep (guarantees zero horizontal collisions)
  const blocksByGen = new Map<number, HouseholdBlock[]>();
  for (const blk of blocks.values()) {
    const arr = blocksByGen.get(blk.gen) ?? [];
    arr.push(blk);
    blocksByGen.set(blk.gen, arr);
  }

  for (const rowBlocks of blocksByGen.values()) {
    rowBlocks.sort((a, b) => (blockX.get(a.id) ?? 0) - (blockX.get(b.id) ?? 0));
    let minAllowedX = -Infinity;
    for (const blk of rowBlocks) {
      const desired = blockX.get(blk.id) ?? 0;
      const actual = Math.max(desired, minAllowedX);
      blockX.set(blk.id, actual);
      minAllowedX = actual + blk.width + SIBLING_GAP;
    }
  }

  // Emit positioned PersonNodes, UnionNodes, and clean orthogonal Edges
  const flowNodes: Node<PersonFlowData | UnionFlowData | GenerationFlowData>[] = [];
  const flowEdges: Edge[] = [];
  const personPos = new Map<string, { x: number; y: number }>();

  for (const blk of blocks.values()) {
    const startX = blockX.get(blk.id) ?? 0;
    const y = blk.gen * GENERATION_ROW_HEIGHT;

    blk.personIds.forEach((pId, idx) => {
      const x = startX + idx * (PERSON_CARD_WIDTH + SPOUSE_GAP);
      personPos.set(pId, { x, y });

      const person = personById.get(pId)!;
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
        position: { x, y },
        data: {
          person,
          resolvedName,
          isUnnamed,
          branchColor: colors.get(person.id) ?? BRANCH_PALETTE[0],
          generation: blk.gen,
          isMe: options.meId === person.id,
          isHighlighted: options.highlightedId === person.id,
          isDimmed: options.dimmedIds ? options.dimmedIds.has(person.id) : false,
          kinshipBadge: options.kinshipLabels?.get(person.id) ?? null,
          duplicateHint,
        },
      });
    });
  }

  // Place UnionNodes cleanly between partners (horizontal bar) or under solo parent
  for (const u of unions) {
    const primaryPartner = u.partnerIds[0];
    const unionColor =
      (primaryPartner && colors.get(primaryPartner)) ?? BRANCH_PALETTE[0];

    let ux = 0;
    let uy = 0;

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

        ux =
          (leftPos.x + PERSON_CARD_WIDTH + rightPos.x) / 2 -
          UNION_NODE_SIZE / 2;
        uy = leftPos.y + PERSON_CARD_HEIGHT / 2 - UNION_NODE_SIZE / 2;

        flowEdges.push({
          id: `e_${leftPerson}_${u.id}`,
          source: leftPerson,
          sourceHandle: "right",
          target: u.id,
          targetHandle: "left",
          type: "straight",
          style: { stroke: unionColor, strokeWidth: 2.5 },
        });

        flowEdges.push({
          id: `e_${rightPerson}_${u.id}`,
          source: rightPerson,
          sourceHandle: "left",
          target: u.id,
          targetHandle: "right",
          type: "straight",
          style: { stroke: unionColor, strokeWidth: 2.5 },
        });
      }
    } else if (u.partnerIds.length === 1) {
      const p1 = u.partnerIds[0];
      const pos1 = personPos.get(p1);
      if (pos1) {
        ux = pos1.x + PERSON_CARD_WIDTH / 2 - UNION_NODE_SIZE / 2;
        uy = pos1.y + PERSON_CARD_HEIGHT + 22;

        flowEdges.push({
          id: `e_${p1}_${u.id}`,
          source: p1,
          sourceHandle: "bottom",
          target: u.id,
          targetHandle: "top",
          type: "straight",
          style: { stroke: unionColor, strokeWidth: 2.2 },
        });
      }
    } else if (u.childIds.length > 0) {
      // Unknown-parent sibling union: place centered just above children
      const childPositions = u.childIds
        .map((cid) => personPos.get(cid))
        .filter((pos): pos is { x: number; y: number } => Boolean(pos));
      if (childPositions.length > 0) {
        const avgX =
          childPositions.reduce((s, p) => s + p.x + PERSON_CARD_WIDTH / 2, 0) /
          childPositions.length;
        const minY = Math.min(...childPositions.map((p) => p.y));
        ux = avgX - UNION_NODE_SIZE / 2;
        uy = minY - 46;
      }
    }

    flowNodes.push({
      id: u.id,
      type: "unionNode",
      position: { x: ux, y: uy },
      data: {
        union: u,
        branchColor: unionColor,
      },
    });

    // Drop clean orthogonal parent -> child edges straight down from union bottom to child top
    for (const cId of u.childIds) {
      flowEdges.push({
        id: `e_${u.id}_${cId}`,
        source: u.id,
        sourceHandle: "bottom",
        target: cId,
        targetHandle: "top",
        type: "smoothstep",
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
        position: { x: minX - 150, y: g * GENERATION_ROW_HEIGHT + 22 },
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
