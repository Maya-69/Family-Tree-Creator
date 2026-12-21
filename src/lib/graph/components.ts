import { wouldCreateCycle } from "./cycle";
import { isUnnamedNode, resolveDisplayTitle } from "./labels";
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

function removeSinglePersonAndPrune(
  graph: GraphState,
  personId: string,
  pruneIsolatedBlanks: boolean
): { graph: GraphState; removedIds: string[] } {
  const removed = new Set<string>([personId]);

  const filterUnions = (
    unions: UnionNode[],
    excluded: Set<string>
  ): UnionNode[] =>
    unions
      .map((u) => ({
        ...u,
        partnerIds: u.partnerIds.filter((id) => !excluded.has(id)),
        childIds: u.childIds.filter((id) => !excluded.has(id)),
      }))
      .filter((u) => {
        if (u.partnerIds.length >= 2) return true;
        if (u.partnerIds.length === 1 && u.childIds.length >= 1) return true;
        if (u.partnerIds.length === 0 && u.childIds.length >= 2) return true;
        return false;
      });

  let unions = filterUnions(graph.unions, removed);
  let persons = graph.persons.filter((p) => !removed.has(p.id));

  if (pruneIsolatedBlanks && persons.length > 1) {
    // Prune any unnamed blank nodes that now have zero remaining edges after deletion
    let changed = true;
    while (changed && persons.length > 1) {
      changed = false;
      const connected = new Set<string>();
      for (const u of unions) {
        for (const pid of u.partnerIds) connected.add(pid);
        for (const cid of u.childIds) connected.add(cid);
      }
      for (const p of persons) {
        if (persons.length - removed.size <= 0) break;
        if (!connected.has(p.id) && isUnnamedNode(p)) {
          // Only prune if it previously had at least one union in the original graph
          const hadOriginalUnion = graph.unions.some(
            (u) => u.partnerIds.includes(p.id) || u.childIds.includes(p.id)
          );
          if (hadOriginalUnion && persons.length > 1) {
            removed.add(p.id);
            changed = true;
          }
        }
      }
      if (changed) {
        persons = graph.persons.filter((p) => !removed.has(p.id));
        unions = filterUnions(graph.unions, removed);
      }
    }
  }

  const nextRootPersonId =
    graph.rootPersonId && !removed.has(graph.rootPersonId)
      ? graph.rootPersonId
      : persons[0]?.id ?? null;

  return {
    graph: {
      ...graph,
      rootPersonId: nextRootPersonId,
      persons,
      unions,
    },
    removedIds: Array.from(removed),
  };
}

export interface DeleteImpactPreview {
  orphanedPersonIds: string[];
  orphanedNames: string[];
}

/**
 * Simulates deleting `personId` and reports any nodes from the same component
 * that would become disconnected/stranded from the component's main trunk.
 */
export function previewDeleteImpact(
  graph: GraphState,
  personId: string
): DeleteImpactPreview {
  if (!graph.persons.some((p) => p.id === personId)) {
    return { orphanedPersonIds: [], orphanedNames: [] };
  }

  const prevComponents = computeComponents(graph);
  const ownerComp = prevComponents.find((c) => c.personIds.includes(personId));
  if (!ownerComp) {
    return { orphanedPersonIds: [], orphanedNames: [] };
  }

  const { graph: afterSingle } = removeSinglePersonAndPrune(graph, personId, false);
  const nextComponents = computeComponents(afterSingle);

  const remainingFromComp = new Set(
    ownerComp.personIds.filter((id) => id !== personId)
  );
  if (remainingFromComp.size <= 1) {
    return { orphanedPersonIds: [], orphanedNames: [] };
  }

  // Pick the surviving trunk sub-component inside `ownerComp`
  const nextGroupsInOwner = nextComponents
    .map((c) => c.personIds.filter((id) => remainingFromComp.has(id)))
    .filter((ids) => ids.length > 0);

  if (nextGroupsInOwner.length <= 1) {
    return { orphanedPersonIds: [], orphanedNames: [] };
  }

  let trunk =
    graph.rootPersonId && graph.rootPersonId !== personId
      ? nextGroupsInOwner.find((ids) => ids.includes(graph.rootPersonId!))
      : undefined;

  if (!trunk) {
    trunk = nextGroupsInOwner.reduce((best, cur) =>
      cur.length > best.length ? cur : best
    );
  }

  const trunkSet = new Set(trunk);
  const personById = new Map(graph.persons.map((p) => [p.id, p]));
  const orphanedPersonIds: string[] = [];
  const orphanedNames: string[] = [];

  for (const id of remainingFromComp) {
    if (!trunkSet.has(id)) {
      orphanedPersonIds.push(id);
      const p = personById.get(id);
      if (p) orphanedNames.push(resolveDisplayTitle(graph, p));
    }
  }

  return { orphanedPersonIds, orphanedNames };
}

/**
 * Clears all profile content from a node (name, birth dates, gender, bio, photo)
 * while keeping its node slot and structural family connections intact.
 */
export function clearPersonContent(
  graph: GraphState,
  personId: string
): GraphState {
  const exists = graph.persons.some((p) => p.id === personId);
  if (!exists) {
    throw new Error("Person not found in this tree.");
  }

  return {
    ...graph,
    persons: graph.persons.map((p) =>
      p.id === personId
        ? {
            ...p,
            displayName: "",
            birthYear: null,
            birthDate: null,
            gender: "unspecified",
            bio: null,
            photoUrl: null,
            isLiving: true,
            isPlaceholder: true,
          }
        : p
    ),
  };
}

export interface DeletePersonOptions {
  cascadeDependents?: boolean;
}

/**
 * Removes `personId` from the graph, strips union memberships,
 * prunes degenerate unions + stranded unnamed blank leaves,
 * and optionally removes dependent severed branch nodes.
 */
export function deletePerson(
  graph: GraphState,
  personId: string,
  options: DeletePersonOptions = {}
): GraphState {
  const exists = graph.persons.some((p) => p.id === personId);
  if (!exists) {
    throw new Error("Person not found in this tree.");
  }
  if (graph.persons.length <= 1) {
    throw new Error("Cannot delete the last remaining person in the tree.");
  }

  const toRemove = new Set<string>([personId]);
  if (options.cascadeDependents) {
    const impact = previewDeleteImpact(graph, personId);
    for (const id of impact.orphanedPersonIds) {
      if (graph.persons.length - toRemove.size <= 1) break;
      toRemove.add(id);
    }
  }

  // First remove target + cascaded dependents, then prune isolated newly-stranded blank leaves
  let working: GraphState = {
    ...graph,
    persons: graph.persons.filter((p) => !toRemove.has(p.id) || p.id === personId),
    unions: graph.unions.map((u) => ({
      ...u,
      partnerIds: u.partnerIds.filter((id) => !toRemove.has(id) || id === personId),
      childIds: u.childIds.filter((id) => !toRemove.has(id) || id === personId),
    })),
  };

  if (working.persons.length <= 1 && toRemove.size > 1) {
    throw new Error("Cannot delete all remaining people in the tree.");
  }

  working = removeSinglePersonAndPrune(working, personId, true).graph;
  return working;
}

/**
 * Detaches a single relationship edge between `subjectId` and `otherId` without
 * deleting either person node. Prunes unions that become empty or partner-only.
 */
export function unlinkRelation(
  graph: GraphState,
  subjectId: string,
  otherId: string,
  kind: "parent" | "partner" | "child"
): GraphState {
  const nextUnions: UnionNode[] = [];
  let changed = false;

  for (const union of graph.unions) {
    let partnerIds = [...union.partnerIds];
    let childIds = [...union.childIds];

    if (kind === "parent" && childIds.includes(subjectId) && partnerIds.includes(otherId)) {
      changed = true;
      childIds = childIds.filter((id) => id !== subjectId);
      if (partnerIds.length > 1) {
        nextUnions.push({
          id: makeUnionId({ ...graph, unions: [...graph.unions, ...nextUnions] }),
          treeId: union.treeId,
          unionType: "unknown",
          startYear: null,
          endYear: null,
          partnerIds: partnerIds.filter((id) => id !== otherId),
          childIds: [subjectId],
        });
      }
    } else if (kind === "child" && partnerIds.includes(subjectId) && childIds.includes(otherId)) {
      changed = true;
      childIds = childIds.filter((id) => id !== otherId);
      if (partnerIds.length > 1) {
        nextUnions.push({
          id: makeUnionId({ ...graph, unions: [...graph.unions, ...nextUnions] }),
          treeId: union.treeId,
          unionType: "unknown",
          startYear: null,
          endYear: null,
          partnerIds: partnerIds.filter((id) => id !== subjectId),
          childIds: [otherId],
        });
      }
    } else if (kind === "partner" && partnerIds.includes(subjectId) && partnerIds.includes(otherId)) {
      changed = true;
      if (childIds.length > 0) {
        partnerIds = partnerIds.filter((id) => id !== otherId);
        nextUnions.push({
          id: makeUnionId({ ...graph, unions: [...graph.unions, ...nextUnions] }),
          treeId: union.treeId,
          unionType: "unknown",
          startYear: null,
          endYear: null,
          partnerIds: [otherId],
          childIds: [],
        });
      } else {
        partnerIds = partnerIds.filter((id) => id !== otherId && id !== subjectId);
      }
    }

    const shouldKeep =
      partnerIds.length >= 2 ||
      (partnerIds.length >= 1 && childIds.length >= 1) ||
      childIds.length >= 2;
    if (shouldKeep) {
      nextUnions.push({
        ...union,
        partnerIds,
        childIds,
      });
    }
  }

  if (!changed) {
    throw new Error("No matching relationship found to unlink.");
  }

  return {
    ...graph,
    unions: nextUnions,
  };
}

/**
 * Moves a child node into a different union belonging to `parentPersonId` (or a new solo
 * union under that parent) so half-siblings and multi-marriage families stay accurate.
 */
export function reassignChildToUnion(
  graph: GraphState,
  childPersonId: string,
  parentPersonId: string,
  targetUnionId: string
): GraphState {
  if (!graph.persons.some((p) => p.id === childPersonId)) {
    throw new Error("Child person not found.");
  }
  if (!graph.persons.some((p) => p.id === parentPersonId)) {
    throw new Error("Parent person not found.");
  }
  if (wouldCreateCycle(graph, parentPersonId, childPersonId)) {
    throw new Error("Invalid move: would create an ancestor cycle.");
  }

  const nextUnions: UnionNode[] = [];
  for (const u of graph.unions) {
    const filteredChildren = u.childIds.filter((id) => id !== childPersonId);
    const keep =
      u.partnerIds.length >= 2 ||
      (u.partnerIds.length >= 1 && filteredChildren.length >= 1) ||
      filteredChildren.length >= 2;
    if (keep) {
      nextUnions.push({
        ...u,
        childIds: filteredChildren,
      });
    }
  }

  if (targetUnionId === "new_solo") {
    nextUnions.push({
      id: makeUnionId({ ...graph, unions: nextUnions }),
      treeId: graph.treeId,
      unionType: "unknown",
      startYear: null,
      endYear: null,
      partnerIds: [parentPersonId],
      childIds: [childPersonId],
    });
  } else {
    const target = nextUnions.find((u) => u.id === targetUnionId);
    if (!target || !target.partnerIds.includes(parentPersonId)) {
      throw new Error("Target union not found for the selected parent.");
    }
    if (!target.childIds.includes(childPersonId)) {
      target.childIds.push(childPersonId);
    }
  }

  return {
    ...graph,
    unions: nextUnions,
  };
}
