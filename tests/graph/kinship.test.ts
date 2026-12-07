import { describe, expect, it } from "vitest";
import { computeKinship } from "@/lib/graph/kinship";
import type { GraphState } from "@/lib/graph/types";

function buildExtendedFamily(): GraphState {
  return {
    treeId: "t1",
    title: "Extended Family",
    rootPersonId: "gp",
    persons: [
      { id: "gp", treeId: "t1", displayName: "Grandpa", birthYear: 1940, gender: "male", bio: null, photoUrl: null, isLiving: false },
      { id: "gm", treeId: "t1", displayName: "Grandma", birthYear: 1942, gender: "female", bio: null, photoUrl: null, isLiving: false },
      { id: "mom", treeId: "t1", displayName: "Mom", birthYear: 1970, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "uncle", treeId: "t1", displayName: "Uncle", birthYear: 1972, gender: "male", bio: null, photoUrl: null, isLiving: true },
      { id: "aunt_inlaw", treeId: "t1", displayName: "Aunt Nadia", birthYear: 1974, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "me", treeId: "t1", displayName: "Me", birthYear: 1998, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "sister", treeId: "t1", displayName: "Sister", birthYear: 2000, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "cousin", treeId: "t1", displayName: "Cousin Omar", birthYear: 2001, gender: "male", bio: null, photoUrl: null, isLiving: true },
      { id: "cousin_kid", treeId: "t1", displayName: "Little Rayan", birthYear: 2024, gender: "male", bio: null, photoUrl: null, isLiving: true },
    ],
    unions: [
      { id: "u1", treeId: "t1", unionType: "marriage", startYear: 1965, partnerIds: ["gp", "gm"], childIds: ["mom", "uncle"] },
      { id: "u2", treeId: "t1", unionType: "marriage", startYear: 1995, partnerIds: ["mom"], childIds: ["me", "sister"] },
      { id: "u3", treeId: "t1", unionType: "marriage", startYear: 1999, partnerIds: ["uncle", "aunt_inlaw"], childIds: ["cousin"] },
      { id: "u4", treeId: "t1", unionType: "marriage", startYear: 2023, partnerIds: ["cousin"], childIds: ["cousin_kid"] },
    ],
  };
}

describe("computeKinship", () => {
  const graph = buildExtendedFamily();

  it("computes direct and collateral blood relationships", () => {
    expect(computeKinship(graph, "me", "me")?.label).toBe("Self");
    expect(computeKinship(graph, "me", "mom")?.label).toBe("Parent");
    expect(computeKinship(graph, "me", "gp")?.label).toBe("Grandparent");
    expect(computeKinship(graph, "me", "sister")?.label).toBe("Sibling");
    expect(computeKinship(graph, "me", "uncle")?.label).toBe("Aunt / Uncle");
    expect(computeKinship(graph, "me", "cousin")?.label).toBe("1st Cousin");
    expect(computeKinship(graph, "me", "cousin_kid")?.label).toBe("1st Cousin once removed");
  });

  it("computes in-law / marriage relations when no blood path exists", () => {
    expect(computeKinship(graph, "uncle", "aunt_inlaw")?.label).toBe("Spouse / Partner");
    expect(computeKinship(graph, "me", "aunt_inlaw")?.label).toBe("Aunt / Uncle (by marriage)");
  });
});
