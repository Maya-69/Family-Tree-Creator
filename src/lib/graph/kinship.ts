import type {
  GraphState,
  KinshipLineageSide,
  KinshipResult,
  KinshipStep,
  PersonNode,
} from "./types";

interface AdjEdge {
  to: string;
  type: "up" | "down" | "spouse";
}

function buildKinshipAdjacency(graph: GraphState): Map<string, AdjEdge[]> {
  const adj = new Map<string, AdjEdge[]>();
  const addEdge = (from: string, to: string, type: AdjEdge["type"]) => {
    const list = adj.get(from) ?? [];
    if (!list.some((e) => e.to === to && e.type === type)) {
      list.push({ to, type });
      adj.set(from, list);
    }
  };

  for (const person of graph.persons) {
    adj.set(person.id, []);
  }

  for (const union of graph.unions) {
    for (let i = 0; i < union.partnerIds.length; i++) {
      for (let j = i + 1; j < union.partnerIds.length; j++) {
        addEdge(union.partnerIds[i], union.partnerIds[j], "spouse");
        addEdge(union.partnerIds[j], union.partnerIds[i], "spouse");
      }
    }

    for (const parentId of union.partnerIds) {
      for (const childId of union.childIds) {
        addEdge(childId, parentId, "up");
        addEdge(parentId, childId, "down");
      }
    }
  }

  return adj;
}

function getBiologicalParentIds(graph: GraphState, personId: string): string[] {
  const set = new Set<string>();
  for (const u of graph.unions) {
    if (u.childIds.includes(personId)) {
      for (const p of u.partnerIds) set.add(p);
    }
  }
  return Array.from(set);
}

function getParentalUnionIds(graph: GraphState, personId: string): string[] {
  return graph.unions.filter((u) => u.childIds.includes(personId)).map((u) => u.id);
}

function resolveLineageSide(
  personById: Map<string, PersonNode>,
  firstUpParentId: string | undefined
): { side: KinshipLineageSide; viaParentName: string | null } {
  if (!firstUpParentId) return { side: "unknown", viaParentName: null };
  const parent = personById.get(firstUpParentId);
  if (!parent) return { side: "unknown", viaParentName: null };
  if (parent.gender === "female") {
    return { side: "maternal", viaParentName: parent.displayName };
  }
  if (parent.gender === "male") {
    return { side: "paternal", viaParentName: parent.displayName };
  }
  return { side: "unknown", viaParentName: parent.displayName };
}

function ordinal(n: number): string {
  if (n === 1) return "1st";
  if (n === 2) return "2nd";
  if (n === 3) return "3rd";
  return `${n}th`;
}

function formatRemoved(removed: number): string {
  if (removed === 0) return "";
  if (removed === 1) return " once removed";
  if (removed === 2) return " twice removed";
  return ` ${removed}x removed`;
}

function formatBloodLabel(
  up: number,
  down: number,
  side: KinshipLineageSide,
  isHalfSibling: boolean,
  viaParentName: string | null
): string {
  if (up === 0 && down === 0) return "Self";
  if (up === 1 && down === 0) return "Parent";
  if (up === 0 && down === 1) return "Child";
  if (up === 0 && down === 2) return "Grandchild";
  if (up === 0 && down >= 3) {
    return `${"Great-".repeat(down - 2)}Grandchild`;
  }

  const sidePrefix =
    side === "maternal" ? "Maternal " : side === "paternal" ? "Paternal " : "";

  if (up === 1 && down === 1) {
    if (!isHalfSibling) return "Sibling";
    if (side === "maternal") return "Half-Sibling (Mom's side)";
    if (side === "paternal") return "Half-Sibling (Dad's side)";
    return viaParentName
      ? `Half-Sibling (via ${viaParentName})`
      : "Half-Sibling";
  }

  if (up === 2 && down === 0) return `${sidePrefix}Grandparent`;
  if (up >= 3 && down === 0) {
    return `${sidePrefix}${"Great-".repeat(up - 2)}Grandparent`;
  }
  if (up === 2 && down === 1) return `${sidePrefix}Aunt / Uncle`;
  if (up >= 3 && down === 1) {
    return `${sidePrefix}${"Great-".repeat(up - 2)}Aunt / Uncle`;
  }
  if (up === 1 && down === 2) return "Niece / Nephew";
  if (up === 1 && down >= 3) return `${"Great-".repeat(down - 2)}Niece / Nephew`;

  const degree = Math.min(up, down) - 1;
  const removed = Math.abs(up - down);
  return `${sidePrefix}${ordinal(degree)} Cousin${formatRemoved(removed)}`;
}

/**
 * Finds the shortest blood kinship path (only `up*` then `down*`), distinguishing:
 * - Full Siblings vs Half-Siblings (shared 1 parent or distinct unions) vs Step-Siblings
 * - Maternal (Mom's side) vs Paternal (Dad's side) lineages
 * Falls back to marriage/in-law paths if no blood path exists.
 */
export function computeKinship(
  graph: GraphState,
  meId: string,
  targetId: string
): KinshipResult | null {
  const personById = new Map(graph.persons.map((p) => [p.id, p]));
  if (!personById.has(meId) || !personById.has(targetId)) return null;

  if (meId === targetId) {
    return {
      meId,
      targetId,
      label: "Self",
      lineageSide: "self",
      viaParentName: null,
      upSteps: 0,
      downSteps: 0,
      spouseHops: 0,
      path: [
        {
          personId: meId,
          displayName: personById.get(meId)!.displayName,
          edge: "start",
        },
      ],
    };
  }

  const adj = buildKinshipAdjacency(graph);

  // Collect all shortest/valid blood paths (up* -> down*) to prefer full-sibling over half-sibling if multiple paths exist
  interface BloodState {
    id: string;
    phase: 0 | 1;
    up: number;
    down: number;
    path: KinshipStep[];
  }

  const bloodVisited = new Set<string>([`${meId}:0`]);
  const bloodQueue: BloodState[] = [
    {
      id: meId,
      phase: 0,
      up: 0,
      down: 0,
      path: [
        {
          personId: meId,
          displayName: personById.get(meId)!.displayName,
          edge: "start",
        },
      ],
    },
  ];

  while (bloodQueue.length > 0) {
    const curr = bloodQueue.shift()!;
    for (const edge of adj.get(curr.id) ?? []) {
      if (edge.type === "spouse") continue;
      if (curr.phase === 1 && edge.type === "up") continue;

      const nextPhase: 0 | 1 = edge.type === "down" ? 1 : 0;
      const key = `${edge.to}:${nextPhase}`;
      if (bloodVisited.has(key)) continue;
      bloodVisited.add(key);

      const nextUp = curr.up + (edge.type === "up" ? 1 : 0);
      const nextDown = curr.down + (edge.type === "down" ? 1 : 0);
      const nextPath: KinshipStep[] = [
        ...curr.path,
        {
          personId: edge.to,
          displayName: personById.get(edge.to)?.displayName ?? "Unknown",
          edge: edge.type,
        },
      ];

      if (edge.to === targetId) {
        const firstUpStep = nextPath.find((s) => s.edge === "up");
        let { side, viaParentName } = resolveLineageSide(
          personById,
          firstUpStep?.personId
        );

        let isHalfSibling = false;
        if (nextUp === 1 && nextDown === 1) {
          const meParents = getBiologicalParentIds(graph, meId);
          const targetParents = getBiologicalParentIds(graph, targetId);
          const shared = meParents.filter((p) => targetParents.includes(p));
          const meUnions = getParentalUnionIds(graph, meId);
          const targetUnions = getParentalUnionIds(graph, targetId);
          const sameUnion = meUnions.some((uid) => targetUnions.includes(uid));

          if (
            shared.length === 1 &&
            (meParents.length >= 2 || targetParents.length >= 2 || !sameUnion)
          ) {
            isHalfSibling = true;
            const resolved = resolveLineageSide(personById, shared[0]);
            side = resolved.side;
            viaParentName = resolved.viaParentName;
          } else if (shared.length >= 2) {
            side = "both";
          }
        } else if (nextUp === 0) {
          side = "self";
        }

        return {
          meId,
          targetId,
          label: formatBloodLabel(nextUp, nextDown, side, isHalfSibling, viaParentName),
          lineageSide: side,
          viaParentName,
          upSteps: nextUp,
          downSteps: nextDown,
          spouseHops: 0,
          path: nextPath,
        };
      }

      bloodQueue.push({
        id: edge.to,
        phase: nextPhase,
        up: nextUp,
        down: nextDown,
        path: nextPath,
      });
    }
  }

  // Fallback: shortest path allowing spouse edges (in-laws, step-siblings, marriage relatives)
  interface GeneralState {
    id: string;
    up: number;
    down: number;
    spouse: number;
    path: KinshipStep[];
  }

  const visited = new Set<string>([meId]);
  const queue: GeneralState[] = [
    {
      id: meId,
      up: 0,
      down: 0,
      spouse: 0,
      path: [
        {
          personId: meId,
          displayName: personById.get(meId)!.displayName,
          edge: "start",
        },
      ],
    },
  ];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const edge of adj.get(curr.id) ?? []) {
      if (visited.has(edge.to)) continue;
      visited.add(edge.to);

      const nextPath: KinshipStep[] = [
        ...curr.path,
        {
          personId: edge.to,
          displayName: personById.get(edge.to)?.displayName ?? "Unknown",
          edge: edge.type,
        },
      ];
      const nextUp = curr.up + (edge.type === "up" ? 1 : 0);
      const nextDown = curr.down + (edge.type === "down" ? 1 : 0);
      const nextSpouse = curr.spouse + (edge.type === "spouse" ? 1 : 0);

      if (edge.to === targetId) {
        const firstUpStep = nextPath.find((s) => s.edge === "up");
        const { side, viaParentName } = resolveLineageSide(
          personById,
          firstUpStep?.personId
        );
        const sideTag =
          side === "maternal"
            ? " (Mom's side)"
            : side === "paternal"
              ? " (Dad's side)"
              : "";

        let label = "Related by marriage";
        if (nextSpouse === 1 && nextUp === 0 && nextDown === 0) {
          label = "Spouse / Partner";
        } else if (nextSpouse === 1 && nextUp === 1 && nextDown === 0) {
          label = "Parent-in-law";
        } else if (nextSpouse === 1 && nextUp === 0 && nextDown === 1) {
          label = "Child-in-law";
        } else if (nextSpouse === 1 && nextUp === 1 && nextDown === 1) {
          // Check if Step-Sibling (me -> up -> parent -> spouse -> step-parent -> down -> target)
          const pattern = nextPath.slice(1).map((s) => s.edge).join(",");
          label =
            pattern === "up,spouse,down"
              ? `Step-Sibling${sideTag}`
              : "Sibling-in-law";
        } else if (nextSpouse === 1 && nextUp === 2 && nextDown === 1) {
          label = `Aunt / Uncle${sideTag || " (by marriage)"}`;
        } else if (nextSpouse === 1 && nextUp === 1 && nextDown === 2) {
          label = "Niece / Nephew (by marriage)";
        }

        return {
          meId,
          targetId,
          label,
          lineageSide: nextUp > 0 ? side : "unknown",
          viaParentName,
          upSteps: nextUp,
          downSteps: nextDown,
          spouseHops: nextSpouse,
          path: nextPath,
        };
      }

      queue.push({
        id: edge.to,
        up: nextUp,
        down: nextDown,
        spouse: nextSpouse,
        path: nextPath,
      });
    }
  }

  return null;
}

/**
 * Computes which relatives belong to Me's maternal or paternal lineage for quick tree filtering.
 */
export function computeLineageBuckets(
  graph: GraphState,
  meId: string
): { maternalIds: Set<string>; paternalIds: Set<string> } {
  const maternalIds = new Set<string>([meId]);
  const paternalIds = new Set<string>([meId]);

  for (const person of graph.persons) {
    if (person.id === meId) continue;
    const res = computeKinship(graph, meId, person.id);
    if (!res) continue;
    if (res.lineageSide === "maternal" || res.lineageSide === "both") {
      maternalIds.add(person.id);
    }
    if (res.lineageSide === "paternal" || res.lineageSide === "both") {
      paternalIds.add(person.id);
    }
  }

  return { maternalIds, paternalIds };
}
