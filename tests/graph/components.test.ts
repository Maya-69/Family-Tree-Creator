import { describe, expect, it } from "vitest";
import {
  computeComponents,
  connectRelation,
  deletePerson,
  mergePersons,
} from "@/lib/graph/components";
import type { GraphState } from "@/lib/graph/types";

describe("computeComponents and stitching", () => {
  it("separates disconnected floating clusters and stitches them on bridge", () => {
    let graph: GraphState = {
      treeId: "t1",
      title: "Khan Family",
      rootPersonId: "gp",
      persons: [
        { id: "gp", treeId: "t1", displayName: "Grandpa Hassan", birthYear: 1940, gender: "male", bio: null, photoUrl: null, isLiving: false },
        { id: "uncle", treeId: "t1", displayName: "Uncle Tariq", birthYear: 1970, gender: "male", bio: null, photoUrl: null, isLiving: true },
        // Floating cluster submitted before bridge is known
        { id: "sara", treeId: "t1", displayName: "Sara", birthYear: 2001, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "mom", treeId: "t1", displayName: "Amina", birthYear: 1972, gender: "female", bio: null, photoUrl: null, isLiving: true },
      ],
      unions: [
        { id: "u1", treeId: "t1", unionType: "marriage", startYear: null, partnerIds: ["gp"], childIds: ["uncle"] },
        { id: "u2", treeId: "t1", unionType: "marriage", startYear: null, partnerIds: ["mom"], childIds: ["sara"] },
      ],
    };

    const before = computeComponents(graph);
    expect(before).toHaveLength(2);
    expect(before[0].isMain).toBe(true);
    expect(before[0].personIds).toEqual(["gp", "uncle"]);
    expect(before[1].isMain).toBe(false);
    expect(before[1].personIds).toEqual(["sara", "mom"]);

    // Now bridge: Amina (mom) is child of Grandpa Hassan
    graph = connectRelation(graph, "mom", "gp", "child_of_anchor");

    const after = computeComponents(graph);
    expect(after).toHaveLength(1);
    expect(after[0].isMain).toBe(true);
    expect(after[0].personIds).toHaveLength(4);
  });

  it("merges duplicate placeholder into canonical node cleanly", () => {
    const graph: GraphState = {
      treeId: "t1",
      title: "Test",
      rootPersonId: "gp",
      persons: [
        { id: "gp", treeId: "t1", displayName: "Grandpa Hassan", birthYear: 1940, gender: "male", bio: null, photoUrl: null, isLiving: false },
        { id: "gp_stub", treeId: "t1", displayName: "Grandpa Hasan", birthYear: null, gender: "male", bio: "Family elder", photoUrl: null, isLiving: false, isPlaceholder: true },
        { id: "mom", treeId: "t1", displayName: "Amina", birthYear: 1972, gender: "female", bio: null, photoUrl: null, isLiving: true },
      ],
      unions: [
        { id: "u1", treeId: "t1", unionType: "unknown", startYear: null, partnerIds: ["gp_stub"], childIds: ["mom"] },
      ],
    };

    const merged = mergePersons(graph, "gp", "gp_stub");
    expect(merged.persons).toHaveLength(2);
    expect(merged.persons.find((p) => p.id === "gp")?.bio).toBe("Family elder");
    expect(merged.unions[0].partnerIds).toEqual(["gp"]);
  });

  it("merges subject's solo-parent union when linking as spouse of anchor", () => {
    let graph: GraphState = {
      treeId: "t1",
      title: "Couple Test",
      rootPersonId: "gp",
      persons: [
        { id: "gp", treeId: "t1", displayName: "Grandpa", birthYear: 1940, gender: "male", bio: null, photoUrl: null, isLiving: false },
        { id: "gm", treeId: "t1", displayName: "Grandma", birthYear: 1944, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "mom", treeId: "t1", displayName: "Mom", birthYear: 1970, gender: "female", bio: null, photoUrl: null, isLiving: true },
      ],
      unions: [],
    };

    // Grandma adds Mom as her child first, then links as spouse of Grandpa
    graph = connectRelation(graph, "mom", "gm", "child_of_anchor");
    graph = connectRelation(graph, "gm", "gp", "spouse_of_anchor");

    expect(graph.unions).toHaveLength(1);
    expect(graph.unions[0].partnerIds.sort()).toEqual(["gm", "gp"]);
    expect(graph.unions[0].childIds).toEqual(["mom"]);
  });

  it("deletes a person, prunes empty unions, and updates rootPersonId", () => {
    const graph: GraphState = {
      treeId: "t1",
      title: "Delete Test",
      rootPersonId: "gp",
      persons: [
        { id: "gp", treeId: "t1", displayName: "Grandpa", birthYear: 1940, gender: "male", bio: null, photoUrl: null, isLiving: false },
        { id: "gm", treeId: "t1", displayName: "Grandma", birthYear: 1944, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "mom", treeId: "t1", displayName: "Mom", birthYear: 1970, gender: "female", bio: null, photoUrl: null, isLiving: true },
      ],
      unions: [
        { id: "u1", treeId: "t1", unionType: "marriage", startYear: 1965, partnerIds: ["gp", "gm"], childIds: ["mom"] },
      ],
    };

    const afterDelete = deletePerson(graph, "gp");
    expect(afterDelete.persons).toHaveLength(2);
    expect(afterDelete.rootPersonId).not.toBe("gp");
    expect(afterDelete.unions[0].partnerIds).toEqual(["gm"]);
    expect(afterDelete.unions[0].childIds).toEqual(["mom"]);

    // Deleting Mom too leaves only Grandma with 0 children -> marriage union is pruned
    const afterDeleteMom = deletePerson(afterDelete, "mom");
    expect(afterDeleteMom.persons).toHaveLength(1);
    expect(afterDeleteMom.unions).toHaveLength(0);

    // Deleting the last person throws cleanly
    expect(() => deletePerson(afterDeleteMom, "gm")).toThrow(/last remaining/i);
  });

  it("supports connecting half-siblings sharing only one parent", () => {
    let graph: GraphState = {
      treeId: "t1",
      title: "Half Sibling Test",
      rootPersonId: "mom",
      persons: [
        { id: "mom", treeId: "t1", displayName: "Mom", birthYear: 1970, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "dad", treeId: "t1", displayName: "Dad", birthYear: 1968, gender: "male", bio: null, photoUrl: null, isLiving: true },
        { id: "me", treeId: "t1", displayName: "Me", birthYear: 1998, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "half", treeId: "t1", displayName: "Half Bro", birthYear: 1991, gender: "male", bio: null, photoUrl: null, isLiving: true },
      ],
      unions: [
        { id: "u1", treeId: "t1", unionType: "marriage", startYear: 1995, partnerIds: ["mom", "dad"], childIds: ["me"] },
      ],
    };

    graph = connectRelation(graph, "half", "me", "sibling_of_anchor", {
      sharedParentId: "mom",
    });

    expect(graph.unions).toHaveLength(2);
    expect(graph.unions[0].childIds).toEqual(["me"]);
    expect(graph.unions[1].partnerIds).toEqual(["mom"]);
    expect(graph.unions[1].childIds).toEqual(["half"]);
  });
});
