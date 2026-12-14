import type { GraphState } from "./types";

export type BilateralSide = "paternal" | "maternal" | "core" | "neutral";

export const BILATERAL_COLORS: Record<BilateralSide, string> = {
  paternal: "#1d4ed8", // Cobalt Blue — Dad's Side (Left)
  core: "#0f766e", // Deep Teal — Core / Focal Person & Direct Family
  maternal: "#be123c", // Crimson Rose — Mom's Side (Right)
  neutral: "#475569", // Slate — Distant / Unclassified Branch
};

export interface BilateralPartition {
  focalPersonId: string | null;
  sides: Map<string, BilateralSide>;
  /** Numerical ordering priority: paternal = -1 (left), core/neutral = 0 (center), maternal = +1 (right). */
  sidePriority: Map<string, number>;
  /** Consistent border/wire color per person according to bilateral side. */
  colors: Map<string, string>;
}

/**
 * Classifies every person in `graph` relative to `focalPersonId` into:
 * - `"paternal"` (Dad, Dad's parents, Dad's siblings/spouses, Dad's cousins & paternal half-siblings)
 * - `"maternal"` (Mom, Mom's parents, Mom's siblings/spouses, Mom's cousins & maternal half-siblings)
 * - `"core"` (Focal person, full siblings, spouses, and focal/core descendants)
 * - `"neutral"` (Unlinked or distant external branches)
 */
export function computeBilateralPartition(
  graph: GraphState,
  focalPersonId: string | null | undefined
): BilateralPartition {
  const sides = new Map<string, BilateralSide>();
  const sidePriority = new Map<string, number>();
  const colors = new Map<string, string>();

  const personById = new Map(graph.persons.map((p) => [p.id, p]));
  const focal =
    focalPersonId && personById.has(focalPersonId)
      ? personById.get(focalPersonId)!
      : null;

  if (!focal) {
    for (const p of graph.persons) {
      sides.set(p.id, "core");
      sidePriority.set(p.id, 0);
      colors.set(p.id, BILATERAL_COLORS.core);
    }
    return { focalPersonId: null, sides, sidePriority, colors };
  }

  // Adjacency helpers
  const parentalUnionsOf = new Map<string, typeof graph.unions>();
  const partnerUnionsOf = new Map<string, typeof graph.unions>();
  for (const p of graph.persons) {
    parentalUnionsOf.set(p.id, []);
    partnerUnionsOf.set(p.id, []);
  }
  for (const u of graph.unions) {
    for (const cid of u.childIds) parentalUnionsOf.get(cid)?.push(u);
    for (const pid of u.partnerIds) partnerUnionsOf.get(pid)?.push(u);
  }

  // Identify Dad (paternal seed) & Mom (maternal seed) from focal's parental union
  const focalParentUnions = parentalUnionsOf.get(focal.id) ?? [];
  const focalParentIds: string[] = [];
  for (const u of focalParentUnions) {
    for (const pid of u.partnerIds) {
      if (!focalParentIds.includes(pid)) focalParentIds.push(pid);
    }
  }

  let dadId: string | null = null;
  let momId: string | null = null;

  for (const pid of focalParentIds) {
    const p = personById.get(pid);
    if (!p) continue;
    if (p.gender === "male" && !dadId) dadId = p.id;
    else if (p.gender === "female" && !momId) momId = p.id;
  }
  // Fallback assignment for unspecified or same-gender parent pairs
  for (const pid of focalParentIds) {
    if (pid === dadId || pid === momId) continue;
    if (!dadId) dadId = pid;
    else if (!momId) momId = pid;
  }

  // 1. Mark Core Set: focal person + full siblings (sharing same parental union) + spouses + descendants
  const coreSet = new Set<string>([focal.id]);
  for (const u of focalParentUnions) {
    for (const sibId of u.childIds) {
      coreSet.add(sibId);
    }
  }

  // Expand Core downwards (descendants + their partners) & include focal/sibling spouses
  const coreQueue = Array.from(coreSet);
  while (coreQueue.length > 0) {
    const curr = coreQueue.shift()!;
    for (const u of partnerUnionsOf.get(curr) ?? []) {
      for (const spouseId of u.partnerIds) {
        if (
          spouseId !== dadId &&
          spouseId !== momId &&
          !coreSet.has(spouseId)
        ) {
          coreSet.add(spouseId);
          // Do not flood upward into a spouse's separate parents; keep spouse in Core
        }
      }
      for (const childId of u.childIds) {
        if (!coreSet.has(childId)) {
          coreSet.add(childId);
          coreQueue.push(childId);
        }
      }
    }
  }

  // 2. Flood Paternal & Maternal sides symmetrically from Dad and Mom seeds
  const floodParentSide = (
    seedId: string | null,
    otherSeedId: string | null
  ): Set<string> => {
    const result = new Set<string>();
    if (!seedId) return result;
    result.add(seedId);

    const bloodQueue: string[] = [seedId];
    const visitedBlood = new Set<string>([seedId]);

    while (bloodQueue.length > 0) {
      const curr = bloodQueue.shift()!;

      // Upward to parents & sideways via parental sibling-unions (aunts, uncles, grandparents)
      for (const pu of parentalUnionsOf.get(curr) ?? []) {
        for (const pId of pu.partnerIds) {
          if (pId === otherSeedId || coreSet.has(pId)) continue;
          result.add(pId);
          if (!visitedBlood.has(pId)) {
            visitedBlood.add(pId);
            bloodQueue.push(pId);
          }
        }
        for (const sibId of pu.childIds) {
          if (sibId === curr || sibId === otherSeedId || coreSet.has(sibId)) continue;
          result.add(sibId);
          if (!visitedBlood.has(sibId)) {
            visitedBlood.add(sibId);
            bloodQueue.push(sibId);
          }
        }
      }

      // Downward & spouse links via partner unions (excluding the union connecting both Dad & Mom -> Core)
      for (const u of partnerUnionsOf.get(curr) ?? []) {
        if (
          curr === seedId &&
          otherSeedId &&
          u.partnerIds.includes(otherSeedId)
        ) {
          continue; // Never cross Dad+Mom's shared union into Mom/Core
        }

        for (const spouseId of u.partnerIds) {
          if (
            spouseId !== curr &&
            spouseId !== otherSeedId &&
            !coreSet.has(spouseId)
          ) {
            result.add(spouseId);
            // If spouse is outside focal union, also keep spouse's ancestors attached smoothly on the same side
            for (const spu of parentalUnionsOf.get(spouseId) ?? []) {
              for (const ancId of spu.partnerIds) {
                if (ancId !== otherSeedId && !coreSet.has(ancId)) {
                  result.add(ancId);
                }
              }
            }
          }
        }

        for (const childId of u.childIds) {
          if (childId === otherSeedId || coreSet.has(childId)) continue;
          result.add(childId);
          if (!visitedBlood.has(childId)) {
            visitedBlood.add(childId);
            bloodQueue.push(childId);
          }
        }
      }
    }

    return result;
  };

  const paternalSet = floodParentSide(dadId, momId);
  const maternalSet = floodParentSide(momId, dadId);

  for (const p of graph.persons) {
    const isPat = paternalSet.has(p.id);
    const isMat = maternalSet.has(p.id);

    let side: BilateralSide = "neutral";
    if (coreSet.has(p.id)) {
      side = "core";
    } else if (isPat && !isMat) {
      side = "paternal";
    } else if (isMat && !isPat) {
      side = "maternal";
    } else if (isPat && isMat) {
      side = "core"; // Dual-lineage (e.g. shared ancestor/relative) stays centered
    }

    sides.set(p.id, side);
    sidePriority.set(
      p.id,
      side === "paternal" ? -1 : side === "maternal" ? 1 : 0
    );
    colors.set(p.id, BILATERAL_COLORS[side]);
  }

  return { focalPersonId: focal.id, sides, sidePriority, colors };
}
