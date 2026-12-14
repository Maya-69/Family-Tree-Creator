import { describe, expect, it } from "vitest";
import {
  clearPersonContent,
  computeComponents,
  connectRelation,
  deletePerson,
  mergePersons,
  previewDeleteImpact,
} from "@/lib/graph/components";
import { resolveDisplayTitle } from "@/lib/graph/labels";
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

  it("clears node content while preserving structural edges and contextual relation label", () => {
    const graph: GraphState = {
      treeId: "t1",
      title: "Clear Test",
      rootPersonId: "dad",
      persons: [
        { id: "dad", treeId: "t1", displayName: "Rajesh", birthYear: 1966, gender: "male", bio: null, photoUrl: null, isLiving: true },
        { id: "son", treeId: "t1", displayName: "Rohit", birthYear: 1995, birthDate: "1995-05-05", gender: "male", bio: "Pune", photoUrl: "/api/uploads/photo/abc.webp", isLiving: true },
      ],
      unions: [
        { id: "u1", treeId: "t1", unionType: "unknown", startYear: null, partnerIds: ["dad"], childIds: ["son"] },
      ],
    };

    const cleared = clearPersonContent(graph, "son");
    const clearedSon = cleared.persons.find((p) => p.id === "son")!;
    expect(clearedSon.displayName).toBe("");
    expect(clearedSon.birthYear).toBeNull();
    expect(clearedSon.birthDate).toBeNull();
    expect(clearedSon.bio).toBeNull();
    expect(clearedSon.photoUrl).toBeNull();
    expect(clearedSon.isPlaceholder).toBe(true);
    expect(cleared.unions[0].childIds).toEqual(["son"]);
    expect(resolveDisplayTitle(cleared, clearedSon)).toBe("Child of Rajesh");
  });

  it("previews severed dependents and supports single delete, cascade delete, and blank-leaf cleanup", () => {
    const graph: GraphState = {
      treeId: "t1",
      title: "Cascade Test",
      rootPersonId: "me",
      persons: [
        { id: "me", treeId: "t1", displayName: "Meera", birthYear: 1995, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "mom", treeId: "t1", displayName: "Sunita", birthYear: 1969, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "nana", treeId: "t1", displayName: "Mohan", birthYear: 1940, gender: "male", bio: null, photoUrl: null, isLiving: false },
        { id: "mama", treeId: "t1", displayName: "Rohit", birthYear: 1970, gender: "male", bio: null, photoUrl: null, isLiving: true },
        { id: "blank_kid", treeId: "t1", displayName: "", birthYear: null, gender: "male", bio: null, photoUrl: null, isLiving: true, isPlaceholder: true },
      ],
      unions: [
        { id: "u_me", treeId: "t1", unionType: "marriage", startYear: 1990, partnerIds: ["mom"], childIds: ["me", "blank_kid"] },
        { id: "u_nana", treeId: "t1", unionType: "marriage", startYear: 1965, partnerIds: ["nana"], childIds: ["mom", "mama"] },
      ],
    };

    // Deleting Sunita leaves Nana + Mama disconnected from root Meera (blank_kid stays linked as Meera's brother)
    const impact = previewDeleteImpact(graph, "mom");
    expect(impact.orphanedPersonIds).toContain("nana");
    expect(impact.orphanedPersonIds).toContain("mama");

    // Single delete of Sunita keeps Mohan & Rohit intact cleanly
    const single = deletePerson(graph, "mom", { cascadeDependents: false });
    expect(single.persons.map((p) => p.id)).toContain("nana");
    expect(single.persons.map((p) => p.id)).toContain("mama");

    // Cascade delete of Sunita removes Sunita + severed Nana & Mama, keeping Meera + her sibling blank_kid
    const cascaded = deletePerson(graph, "mom", { cascadeDependents: true });
    expect(cascaded.persons.map((p) => p.id)).toEqual(["me", "blank_kid"]);
    expect(cascaded.unions).toHaveLength(1);
    expect(cascaded.unions[0].childIds).toEqual(["me", "blank_kid"]);

    // Deleting a node that holds a stranded 0-other-link blank leaf auto-cleans that dead blank leaf too
    const withSoloBlank: GraphState = {
      ...cascaded,
      persons: [
        ...cascaded.persons,
        { id: "only_parent", treeId: "t1", displayName: "Aunt", birthYear: 1975, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "orphan_blank", treeId: "t1", displayName: "", birthYear: null, gender: "male", bio: null, photoUrl: null, isLiving: true, isPlaceholder: true },
      ],
      unions: [
        ...cascaded.unions,
        { id: "u_solo", treeId: "t1", unionType: "unknown", startYear: null, partnerIds: ["only_parent"], childIds: ["orphan_blank"] },
      ],
    };
    const afterSoloDelete = deletePerson(withSoloBlank, "only_parent");
    expect(afterSoloDelete.persons.some((p) => p.id === "orphan_blank")).toBe(false);
  });
});
