import type { GraphState } from "./types";

/**
 * Builds a directed adjacency list from each child to all known parents
 * across union nodes in the graph.
 */
export function buildChildToParentsMap(graph: GraphState): Map<string, Set<string>> {
  const parentsOf = new Map<string, Set<string>>();

  for (const person of graph.persons) {
    parentsOf.set(person.id, new Set());
  }

  for (const union of graph.unions) {
    for (const childId of union.childIds) {
      let parentSet = parentsOf.get(childId);
      if (!parentSet) {
        parentSet = new Set();
        parentsOf.set(childId, parentSet);
      }
      for (const partnerId of union.partnerIds) {
        parentSet.add(partnerId);
      }
    }
  }

  return parentsOf;
}

/**
 * Returns true if adding a parent -> child relation would introduce a directed
 * ancestor cycle (i.e. parentId === childId or childId is already an ancestor of parentId).
 */
export function wouldCreateCycle(
  graph: GraphState,
  parentId: string,
  childId: string
): boolean {
  if (parentId === childId) return true;

  const parentsOf = buildChildToParentsMap(graph);
  const visited = new Set<string>();
  const stack: string[] = [parentId];

  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current === childId) return true;
    if (visited.has(current)) continue;
    visited.add(current);

    const parents = parentsOf.get(current);
    if (!parents) continue;
    for (const nextParent of parents) {
      if (!visited.has(nextParent)) {
        stack.push(nextParent);
      }
    }
  }

  return false;
}
