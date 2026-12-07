import { describe, expect, it } from "vitest";
import { wouldCreateCycle } from "@/lib/graph/cycle";
import type { GraphState } from "@/lib/graph/types";

function baseGraph(): GraphState {
  return {
    treeId: "t1",
    title: "Test Family",
    rootPersonId: "gp",
    persons: [
      { id: "gp", treeId: "t1", displayName: "Grandpa", birthYear: 1940, gender: "male", bio: null, photoUrl: null, isLiving: false },
      { id: "mom", treeId: "t1", displayName: "Mom", birthYear: 1970, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "me", treeId: "t1", displayName: "Me", birthYear: 1998, gender: "nonbinary", bio: null, photoUrl: null, isLiving: true },
    ],
    unions: [
      { id: "u1", treeId: "t1", unionType: "marriage", startYear: 1968, partnerIds: ["gp"], childIds: ["mom"] },
      { id: "u2", treeId: "t1", unionType: "marriage", startYear: 1995, partnerIds: ["mom"], childIds: ["me"] },
    ],
  };
}

describe("wouldCreateCycle", () => {
  it("blocks self-parenting", () => {
    expect(wouldCreateCycle(baseGraph(), "me", "me")).toBe(true);
  });

  it("blocks making a descendant a parent of their ancestor", () => {
    expect(wouldCreateCycle(baseGraph(), "me", "gp")).toBe(true);
    expect(wouldCreateCycle(baseGraph(), "me", "mom")).toBe(true);
  });

  it("allows valid parent-child additions", () => {
    const g = baseGraph();
    g.persons.push({
      id: "uncle",
      treeId: "t1",
      displayName: "Uncle",
      birthYear: 1973,
      gender: "male",
      bio: null,
      photoUrl: null,
      isLiving: true,
    });
    expect(wouldCreateCycle(g, "gp", "uncle")).toBe(false);
  });
});
