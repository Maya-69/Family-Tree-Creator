import type { GraphState, KinshipResult, KinshipStep } from "./types";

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

function formatBloodLabel(up: number, down: number): string {
  if (up === 0 && down === 0) return "Self";
  if (up === 1 && down === 0) return "Parent";
  if (up === 2 && down === 0) return "Grandparent";
  if (up >= 3 && down === 0) {
    return `${"Great-".repeat(up - 2)}Grandparent`;
  }
  if (up === 0 && down === 1) return "Child";
  if (up === 0 && down === 2) return "Grandchild";
  if (up === 0 && down >= 3) {
    return `${"Great-".repeat(down - 2)}Grandchild`;
  }
  if (up === 1 && down === 1) return "Sibling";
  if (up === 2 && down === 1) return "Aunt / Uncle";
  if (up >= 3 && down === 1) return `${"Great-".repeat(up - 2)}Aunt / Uncle`;
  if (up === 1 && down === 2) return "Niece / Nephew";
  if (up === 1 && down >= 3) return `${"Great-".repeat(down - 2)}Niece / Nephew`;

  const degree = Math.min(up, down) - 1;
  const removed = Math.abs(up - down);
  return `${ordinal(degree)} Cousin${formatRemoved(removed)}`;
}

/**
 * Finds the shortest blood kinship path (only `up*` then `down*`), and if none exists,
 * falls back to shortest path allowing `spouse` transitions (e.g. in-laws / aunt by marriage).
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

  // 1. Try pure blood-path BFS where phase 0 = going up, phase 1 = going down (never down -> up)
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
        return {
          meId,
          targetId,
          label: formatBloodLabel(nextUp, nextDown),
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

  // 2. Fallback: general shortest path including spouse edges (in-laws / marriage links)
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
        let label = "Related by marriage";
        if (nextSpouse === 1 && nextUp === 0 && nextDown === 0) {
          label = "Spouse / Partner";
        } else if (nextSpouse === 1 && nextUp === 1 && nextDown === 0) {
          label = "Parent-in-law";
        } else if (nextSpouse === 1 && nextUp === 0 && nextDown === 1) {
          label = "Child-in-law";
        } else if (nextSpouse === 1 && nextUp === 1 && nextDown === 1) {
          label = "Sibling-in-law";
        } else if (nextSpouse === 1 && nextUp === 2 && nextDown === 1) {
          label = "Aunt / Uncle (by marriage)";
        } else if (nextSpouse === 1 && nextUp === 1 && nextDown === 2) {
          label = "Niece / Nephew (by marriage)";
        }

        return {
          meId,
          targetId,
          label,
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
