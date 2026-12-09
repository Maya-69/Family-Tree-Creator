import { wouldCreateCycle } from "./cycle";
import type {
  AnchorRelationType,
  ComponentCluster,
  GraphState,
  PersonNode,
  UnionNode,
} from "./types";

/** Disjoint Set Union (Union-Find) with path compression and union by rank. */
export class UnionFind {
  private parent = new Map<string, string>();
  private rank = new Map<string, number>();

  constructor(ids: Iterable<string>) {
    for (const id of ids) {
      this.parent.set(id, id);
      this.rank.set(id, 0);
    }
  }

  find(id: string): string {
    const p = this.parent.get(id);
    if (p === undefined) {
      this.parent.set(id, id);
      this.rank.set(id, 0);
      return id;
    }
    if (p !== id) {
      const root = this.find(p);
      this.parent.set(id, root);
      return root;
    }
    return id;
  }

  union(a: string, b: string): void {
    const rootA = this.find(a);
    const rootB = this.find(b);
    if (rootA === rootB) return;

    const rankA = this.rank.get(rootA) ?? 0;
    const rankB = this.rank.get(rootB) ?? 0;
    if (rankA < rankB) {
      this.parent.set(rootA, rootB);
    } else if (rankA > rankB) {
      this.parent.set(rootB, rootA);
    } else {
      this.parent.set(rootB, rootA);
      this.rank.set(rootA, rankA + 1);
    }
  }
}

/**
 * Computes connected components across the Bipartite Union-DAG.
 * The component containing `rootPersonId` (or the largest component) is marked `isMain: true`.
 */
export function computeComponents(graph: GraphState): ComponentCluster[] {
  const personById = new Map(graph.persons.map((p) => [p.id, p]));
  const uf = new UnionFind(graph.persons.map((p) => p.id));

  for (const union of graph.unions) {
    const members = [...union.partnerIds, ...union.childIds].filter((id) =>
      personById.has(id)
    );
    if (members.length < 2) continue;
    const anchor = members[0];
    for (let i = 1; i < members.length; i++) {
      uf.union(anchor, members[i]);
    }
  }

  const groupedPersons = new Map<string, string[]>();
  for (const person of graph.persons) {
    const root = uf.find(person.id);
    const list = groupedPersons.get(root) ?? [];
    list.push(person.id);
    groupedPersons.set(root, list);
  }

  const groupedUnions = new Map<string, string[]>();
  for (const union of graph.unions) {
    const firstMember = [...union.partnerIds, ...union.childIds].find((id) =>
      personById.has(id)
    );
    if (!firstMember) continue;
    const root = uf.find(firstMember);
    const list = groupedUnions.get(root) ?? [];
    list.push(union.id);
    groupedUnions.set(root, list);
  }

  if (groupedPersons.size === 0) return [];

  const rootComponentId =
    graph.rootPersonId && personById.has(graph.rootPersonId)
      ? uf.find(graph.rootPersonId)
      : null;

  let mainComponentId = rootComponentId;
  if (!mainComponentId) {
    let bestSize = -1;
    for (const [compId, ids] of groupedPersons.entries()) {
      if (ids.length > bestSize) {
        bestSize = ids.length;
        mainComponentId = compId;
      }
    }
  }

  const clusters: ComponentCluster[] = [];
  for (const [componentId, personIds] of groupedPersons.entries()) {
    const isMain = componentId === mainComponentId;
    const firstPerson = personById.get(personIds[0]);
    const label = isMain
      ? graph.title
      : personIds.length === 1
        ? `${firstPerson?.displayName ?? "Unknown"} (unlinked)`
        : `${firstPerson?.displayName ?? "Branch"} + ${personIds.length - 1} waiting`;

    clusters.push({
      componentId,
      isMain,
      personIds,
      unionIds: groupedUnions.get(componentId) ?? [],
      label,
    });
  }

  clusters.sort((a, b) => {
    if (a.isMain !== b.isMain) return a.isMain ? -1 : 1;
    return b.personIds.length - a.personIds.length;
  });

  return clusters;
}

function makeUnionId(graph: GraphState): string {
  return `u_${graph.unions.length + 1}_${Math.random().toString(36).slice(2, 8)}`;
}

function findUnionWithParent(graph: GraphState, parentId: string): UnionNode | undefined {
  return (
    graph.unions.find(
      (u) => u.partnerIds.includes(parentId) && u.partnerIds.length >= 2
    ) ?? graph.unions.find((u) => u.partnerIds.includes(parentId))
  );
}

function findUnionWithChild(graph: GraphState, childId: string): UnionNode | undefined {
  return graph.unions.find((u) => u.childIds.includes(childId));
}

export interface ConnectRelationOptions {
  /** For sibling_of_anchor: attach as half-sibling sharing only this specific parent. */
  sharedParentId?: string | null;
  /** For child_of_anchor: attach to a specific union, or "new_solo" for a different partner. */
  targetUnionId?: string | null;
}

/**
 * Safely attaches `subjectId` to `anchorId` according to `relation` in a cloned GraphState,
 * enforcing the DAG acyclicity invariant for parent/child edges.
 */
export function connectRelation(
  graph: GraphState,
  subjectId: string,
  anchorId: string,
  relation: AnchorRelationType,
  options: ConnectRelationOptions = {}
): GraphState {
  if (subjectId === anchorId) {
    throw new Error("A person cannot be linked to themselves.");
  }

  const next: GraphState = {
    ...graph,
    persons: [...graph.persons],
    unions: graph.unions.map((u) => ({
      ...u,
      partnerIds: [...u.partnerIds],
      childIds: [...u.childIds],
    })),
  };

  if (relation === "spouse_of_anchor") {
    const existing = next.unions.find(
      (u) => u.partnerIds.includes(anchorId) && u.partnerIds.includes(subjectId)
    );
    if (existing) return next;

    // Merge solo-parent unions from either side so children attach to the couple's union
    const anchorSolo = next.unions.find(
      (u) => u.partnerIds.length === 1 && u.partnerIds[0] === anchorId
    );
    const subjectSolo = next.unions.find(
      (u) => u.partnerIds.length === 1 && u.partnerIds[0] === subjectId
    );

    if (anchorSolo && subjectSolo) {
      anchorSolo.partnerIds.push(subjectId);
      for (const cid of subjectSolo.childIds) {
        if (!anchorSolo.childIds.includes(cid)) anchorSolo.childIds.push(cid);
      }
      next.unions = next.unions.filter((u) => u.id !== subjectSolo.id);
      return next;
    }

    if (anchorSolo) {
      anchorSolo.partnerIds.push(subjectId);
      return next;
    }

    if (subjectSolo) {
      subjectSolo.partnerIds.push(anchorId);
      return next;
    }

    next.unions.push({
      id: makeUnionId(next),
      treeId: next.treeId,
      unionType: "marriage",
      startYear: null,
      partnerIds: [anchorId, subjectId],
      childIds: [],
    });
    return next;
  }

  if (relation === "child_of_anchor") {
    if (wouldCreateCycle(next, anchorId, subjectId)) {
      throw new Error("Invalid relationship: would create an ancestor cycle.");
    }
    if (options.targetUnionId === "new_solo") {
      next.unions.push({
        id: makeUnionId(next),
        treeId: next.treeId,
        unionType: "unknown",
        startYear: null,
        partnerIds: [anchorId],
        childIds: [subjectId],
      });
      return next;
    }
    if (options.targetUnionId) {
      const explicitUnion = next.unions.find((u) => u.id === options.targetUnionId);
      if (explicitUnion && explicitUnion.partnerIds.includes(anchorId)) {
        if (!explicitUnion.childIds.includes(subjectId)) {
          explicitUnion.childIds.push(subjectId);
        }
        return next;
      }
    }
    const existingChildUnion = findUnionWithChild(next, subjectId);
    if (existingChildUnion) {
      if (!existingChildUnion.partnerIds.includes(anchorId)) {
        existingChildUnion.partnerIds.push(anchorId);
      }
      return next;
    }
    const parentUnion = findUnionWithParent(next, anchorId);
    if (parentUnion) {
      if (!parentUnion.childIds.includes(subjectId)) {
        parentUnion.childIds.push(subjectId);
      }
      return next;
    }
    next.unions.push({
      id: makeUnionId(next),
      treeId: next.treeId,
      unionType: "unknown",
      startYear: null,
      partnerIds: [anchorId],
      childIds: [subjectId],
    });
    return next;
  }

  if (relation === "parent_of_anchor") {
    if (wouldCreateCycle(next, subjectId, anchorId)) {
      throw new Error("Invalid relationship: would create an ancestor cycle.");
    }
    const anchorChildUnion = findUnionWithChild(next, anchorId);
    if (anchorChildUnion) {
      if (!anchorChildUnion.partnerIds.includes(subjectId)) {
        anchorChildUnion.partnerIds.push(subjectId);
      }
      return next;
    }
    const subjectParentUnion = findUnionWithParent(next, subjectId);
    if (subjectParentUnion) {
      if (!subjectParentUnion.childIds.includes(anchorId)) {
        subjectParentUnion.childIds.push(anchorId);
      }
      return next;
    }
    next.unions.push({
      id: makeUnionId(next),
      treeId: next.treeId,
      unionType: "unknown",
      startYear: null,
      partnerIds: [subjectId],
      childIds: [anchorId],
    });
    return next;
  }

  // sibling_of_anchor
  if (options.sharedParentId) {
    const sharedParentId = options.sharedParentId;
    if (wouldCreateCycle(next, sharedParentId, subjectId)) {
      throw new Error("Invalid half-sibling link: would create an ancestor cycle.");
    }
    // Find a union where sharedParentId is the ONLY partner (half-sibling union), or create one
    const soloHalfUnion = next.unions.find(
      (u) => u.partnerIds.length === 1 && u.partnerIds[0] === sharedParentId
    );
    if (soloHalfUnion) {
      if (!soloHalfUnion.childIds.includes(subjectId)) {
        soloHalfUnion.childIds.push(subjectId);
      }
      return next;
    }
    next.unions.push({
      id: makeUnionId(next),
      treeId: next.treeId,
      unionType: "unknown",
      startYear: null,
      partnerIds: [sharedParentId],
      childIds: [subjectId],
    });
    return next;
  }

  // Same parents: attach both to the same parental union
  const anchorParentUnion = findUnionWithChild(next, anchorId);
  if (anchorParentUnion) {
    for (const pId of anchorParentUnion.partnerIds) {
      if (wouldCreateCycle(next, pId, subjectId)) {
        throw new Error("Invalid sibling link: would create an ancestor cycle.");
      }
    }
    if (!anchorParentUnion.childIds.includes(subjectId)) {
      anchorParentUnion.childIds.push(subjectId);
    }
    return next;
  }

  const subjectParentUnion = findUnionWithChild(next, subjectId);
  if (subjectParentUnion) {
    for (const pId of subjectParentUnion.partnerIds) {
      if (wouldCreateCycle(next, pId, anchorId)) {
        throw new Error("Invalid sibling link: would create an ancestor cycle.");
      }
    }
    if (!subjectParentUnion.childIds.includes(anchorId)) {
      subjectParentUnion.childIds.push(anchorId);
    }
    return next;
  }

  next.unions.push({
    id: makeUnionId(next),
    treeId: next.treeId,
    unionType: "unknown",
    startYear: null,
    partnerIds: [],
    childIds: [anchorId, subjectId],
  });
  return next;
}

/**
 * Merges `duplicatePersonId` into `canonicalPersonId`, preserving all union references
 * and replacing non-empty profile fields if canonical is missing them.
 */
export function mergePersons(
  graph: GraphState,
  canonicalPersonId: string,
  duplicatePersonId: string
): GraphState {
  if (canonicalPersonId === duplicatePersonId) return graph;
  const canonical = graph.persons.find((p) => p.id === canonicalPersonId);
  const duplicate = graph.persons.find((p) => p.id === duplicatePersonId);
  if (!canonical || !duplicate) {
    throw new Error("Both persons must exist in the tree to merge.");
  }

  const mergedCanonical: PersonNode = {
    ...canonical,
    birthYear: canonical.birthYear ?? duplicate.birthYear,
    bio: canonical.bio ?? duplicate.bio,
    photoUrl: canonical.photoUrl ?? duplicate.photoUrl,
    isPlaceholder: canonical.isPlaceholder && duplicate.isPlaceholder,
  };

  const persons = graph.persons
    .filter((p) => p.id !== duplicatePersonId)
    .map((p) => (p.id === canonicalPersonId ? mergedCanonical : p));

  const unions = graph.unions.map((u) => {
    const partnerIds = Array.from(
      new Set(u.partnerIds.map((id) => (id === duplicatePersonId ? canonicalPersonId : id)))
    );
    const childIds = Array.from(
      new Set(u.childIds.map((id) => (id === duplicatePersonId ? canonicalPersonId : id)))
    );
    return { ...u, partnerIds, childIds };
  });

  return {
    ...graph,
    rootPersonId:
      graph.rootPersonId === duplicatePersonId ? canonicalPersonId : graph.rootPersonId,
    persons,
    unions,
  };
}

/**
 * Removes `personId` from the graph, strips their union memberships,
 * and prunes degenerate unions (e.g. empty unions or 1-member non-parent unions).
 */
export function deletePerson(graph: GraphState, personId: string): GraphState {
  const exists = graph.persons.some((p) => p.id === personId);
  if (!exists) {
    throw new Error("Person not found in this tree.");
  }
  if (graph.persons.length <= 1) {
    throw new Error("Cannot delete the last remaining person in the tree.");
  }

  const persons = graph.persons.filter((p) => p.id !== personId);
  const unions = graph.unions
    .map((u) => ({
      ...u,
      partnerIds: u.partnerIds.filter((id) => id !== personId),
      childIds: u.childIds.filter((id) => id !== personId),
    }))
    .filter((u) => {
      // Keep union only if it still connects >= 2 people or represents a parent->child link
      if (u.partnerIds.length >= 2) return true;
      if (u.partnerIds.length === 1 && u.childIds.length >= 1) return true;
      if (u.partnerIds.length === 0 && u.childIds.length >= 2) return true;
      return false;
    });

  const nextRootPersonId =
    graph.rootPersonId === personId ? persons[0]?.id ?? null : graph.rootPersonId;

  return {
    ...graph,
    rootPersonId: nextRootPersonId,
    persons,
    unions,
  };
}
