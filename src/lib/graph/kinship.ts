import type { CanonicalKinshipKey } from "./kinship-i18n";
import type {
  GenderOption,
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

function resolveBloodCanonicalKey(
  personById: Map<string, PersonNode>,
  me: PersonNode,
  target: PersonNode,
  up: number,
  down: number,
  side: KinshipLineageSide,
  isHalfSibling: boolean,
  path: KinshipStep[]
): CanonicalKinshipKey | undefined {
  const tg: GenderOption = target.gender;

  if (up === 0 && down === 0) return "self";
  if (up === 1 && down === 0) {
    return tg === "male" ? "father" : tg === "female" ? "mother" : "parent";
  }
  if (up === 0 && down === 1) {
    return tg === "male" ? "son" : tg === "female" ? "daughter" : "child";
  }
  if (up === 2 && down === 0) {
    if (side === "paternal") {
      return tg === "male"
        ? "paternal_grandfather"
        : tg === "female"
          ? "paternal_grandmother"
          : "paternal_grandparent";
    }
    if (side === "maternal") {
      return tg === "male"
        ? "maternal_grandfather"
        : tg === "female"
          ? "maternal_grandmother"
          : "maternal_grandparent";
    }
    return tg === "male"
      ? "grandfather"
      : tg === "female"
        ? "grandmother"
        : "grandparent";
  }
  if (up === 0 && down === 2) {
    return tg === "male"
      ? "grandson"
      : tg === "female"
        ? "granddaughter"
        : "grandchild";
  }

  if (up === 1 && down === 1) {
    if (isHalfSibling) {
      if (side === "maternal") {
        return tg === "male"
          ? "half_brother_maternal"
          : tg === "female"
            ? "half_sister_maternal"
            : "half_sibling_maternal";
      }
      if (side === "paternal") {
        return tg === "male"
          ? "half_brother_paternal"
          : tg === "female"
            ? "half_sister_paternal"
            : "half_sibling_paternal";
      }
      return "half_sibling";
    }
    const older =
      me.birthYear !== null && target.birthYear !== null
        ? target.birthYear < me.birthYear
        : null;
    if (tg === "male") {
      return older === true
        ? "elder_brother"
        : older === false
          ? "younger_brother"
          : "brother";
    }
    if (tg === "female") {
      return older === true
        ? "elder_sister"
        : older === false
          ? "younger_sister"
          : "sister";
    }
    return "sibling";
  }

  if (up === 2 && down === 1) {
    const parent = path[1] ? personById.get(path[1].personId) : undefined;
    if (side === "paternal") {
      if (tg === "male") {
        if (parent?.birthYear && target.birthYear) {
          return target.birthYear < parent.birthYear
            ? "paternal_uncle_elder"
            : "paternal_uncle_younger";
        }
        return "paternal_uncle";
      }
      if (tg === "female") return "paternal_aunt_blood";
    }
    if (side === "maternal") {
      if (tg === "male") return "maternal_uncle";
      if (tg === "female") return "maternal_aunt_blood";
    }
    return "aunt_uncle";
  }

  if (up === 1 && down === 2) {
    const sib = path[1] ? personById.get(path[1].personId) : undefined;
    if (sib?.gender === "male") {
      return tg === "male"
        ? "nephew_brother_side"
        : tg === "female"
          ? "niece_brother_side"
          : "niece_nephew";
    }
    if (sib?.gender === "female") {
      return tg === "male"
        ? "nephew_sister_side"
        : tg === "female"
          ? "niece_sister_side"
          : "niece_nephew";
    }
    return tg === "male" ? "nephew" : tg === "female" ? "niece" : "niece_nephew";
  }

  // 1st Cousin (up === 2 && down === 2): path = [me, parent, gp, parentSibling, target]
  if (up === 2 && down === 2) {
    const parentSibling = path[3] ? personById.get(path[3].personId) : undefined;
    if (side === "paternal") {
      if (parentSibling?.gender === "male") {
        return tg === "male"
          ? "cousin_paternal_uncle_son"
          : tg === "female"
            ? "cousin_paternal_uncle_daughter"
            : "cousin_paternal";
      }
      if (parentSibling?.gender === "female") {
        return tg === "male"
          ? "cousin_paternal_aunt_son"
          : tg === "female"
            ? "cousin_paternal_aunt_daughter"
            : "cousin_paternal";
      }
      return "cousin_paternal";
    }
    if (side === "maternal") {
      if (parentSibling?.gender === "male") {
        return tg === "male"
          ? "cousin_maternal_uncle_son"
          : tg === "female"
            ? "cousin_maternal_uncle_daughter"
            : "cousin_maternal";
      }
      if (parentSibling?.gender === "female") {
        return tg === "male"
          ? "cousin_maternal_aunt_son"
          : tg === "female"
            ? "cousin_maternal_aunt_daughter"
            : "cousin_maternal";
      }
      return "cousin_maternal";
    }
    return "cousin";
  }

  return undefined;
}

/**
 * Finds the shortest blood kinship path (only `up*` then `down*`), distinguishing:
 * - Full Siblings vs Half-Siblings (shared 1 parent or distinct unions) vs Step-Siblings
 * - Maternal (Mom's side) vs Paternal (Dad's side) lineages
 * - CanonicalKinshipKey for single-source multi-language translation (EN / HI / MR)
 */
export function computeKinship(
  graph: GraphState,
  meId: string,
  targetId: string
): KinshipResult | null {
  const personById = new Map(graph.persons.map((p) => [p.id, p]));
  const me = personById.get(meId);
  const target = personById.get(targetId);
  if (!me || !target) return null;

  if (meId === targetId) {
    return {
      meId,
      targetId,
      label: "Self",
      canonicalKey: "self",
      lineageSide: "self",
      viaParentName: null,
      upSteps: 0,
      downSteps: 0,
      spouseHops: 0,
      path: [
        {
          personId: meId,
          displayName: me.displayName,
          edge: "start",
        },
      ],
    };
  }

  const adj = buildKinshipAdjacency(graph);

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
          displayName: me.displayName,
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

        const canonicalKey = resolveBloodCanonicalKey(
          personById,
          me,
          target,
          nextUp,
          nextDown,
          side,
          isHalfSibling,
          nextPath
        );

        return {
          meId,
          targetId,
          label: formatBloodLabel(nextUp, nextDown, side, isHalfSibling, viaParentName),
          canonicalKey,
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

  // Fallback: shortest path allowing spouse edges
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
          displayName: me.displayName,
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
        let canonicalKey: CanonicalKinshipKey = "related_by_marriage";

        if (nextSpouse === 1 && nextUp === 0 && nextDown === 0) {
          label = "Spouse / Partner";
          canonicalKey =
            target.gender === "male"
              ? "husband"
              : target.gender === "female"
                ? "wife"
                : "spouse";
        } else if (nextSpouse === 1 && nextUp === 1 && nextDown === 0) {
          label = "Parent-in-law";
          canonicalKey =
            target.gender === "male"
              ? "father_in_law"
              : target.gender === "female"
                ? "mother_in_law"
                : "parent_in_law";
        } else if (nextSpouse === 1 && nextUp === 0 && nextDown === 1) {
          label = "Child-in-law";
          canonicalKey =
            target.gender === "male"
              ? "son_in_law"
              : target.gender === "female"
                ? "daughter_in_law"
                : "child_in_law";
        } else if (nextSpouse === 1 && nextUp === 1 && nextDown === 1) {
          const pattern = nextPath.slice(1).map((s) => s.edge).join(",");
          if (pattern === "up,spouse,down") {
            label = `Step-Sibling${sideTag}`;
            canonicalKey = "step_sibling";
          } else {
            label = "Sibling-in-law";
            canonicalKey =
              target.gender === "male"
                ? "brother_in_law"
                : target.gender === "female"
                  ? "sister_in_law"
                  : "sibling_in_law";
          }
        } else if (nextSpouse === 1 && nextUp === 2 && nextDown === 1) {
          label = `Aunt / Uncle${sideTag || " (by marriage)"}`;
          const bloodAuntUncle = pathBloodAuntUncleGender(nextPath, personById);
          if (side === "paternal") {
            canonicalKey =
              bloodAuntUncle === "male"
                ? "paternal_aunt_spouse"
                : bloodAuntUncle === "female"
                  ? "paternal_aunt_husband"
                  : "aunt_uncle_marriage";
          } else if (side === "maternal") {
            canonicalKey =
              bloodAuntUncle === "male"
                ? "maternal_uncle_spouse"
                : bloodAuntUncle === "female"
                  ? "maternal_aunt_husband"
                  : "aunt_uncle_marriage";
          } else {
            canonicalKey = "aunt_uncle_marriage";
          }
        } else if (nextSpouse === 1 && nextUp === 1 && nextDown === 2) {
          label = "Niece / Nephew (by marriage)";
          canonicalKey = "niece_nephew_marriage";
        }

        return {
          meId,
          targetId,
          label,
          canonicalKey,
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

function pathBloodAuntUncleGender(
  path: KinshipStep[],
  personById: Map<string, PersonNode>
): GenderOption {
  // Expected: [me, parent(up), gp(up), bloodAuntUncle(down), spouseOfAuntUncle(spouse)]
  const bloodStep = path.length >= 2 ? path[path.length - 2] : undefined;
  if (!bloodStep) return "unspecified";
  return personById.get(bloodStep.personId)?.gender ?? "unspecified";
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
