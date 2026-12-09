import { describe, expect, it } from "vitest";
import { computeKinship, computeLineageBuckets } from "@/lib/graph/kinship";
import type { GraphState } from "@/lib/graph/types";

function buildExtendedFamily(): GraphState {
  return {
    treeId: "t1",
    title: "Extended Family",
    rootPersonId: "gp",
    persons: [
      { id: "gp", treeId: "t1", displayName: "Grandpa", birthYear: 1940, gender: "male", bio: null, photoUrl: null, isLiving: false },
      { id: "gm", treeId: "t1", displayName: "Grandma", birthYear: 1942, gender: "female", bio: null, photoUrl: null, isLiving: false },
      { id: "pat_gp", treeId: "t1", displayName: "Dad's Father", birthYear: 1938, gender: "male", bio: null, photoUrl: null, isLiving: false },
      { id: "mom", treeId: "t1", displayName: "Mom", birthYear: 1970, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "dad", treeId: "t1", displayName: "Dad", birthYear: 1968, gender: "male", bio: null, photoUrl: null, isLiving: true },
      { id: "uncle", treeId: "t1", displayName: "Uncle", birthYear: 1972, gender: "male", bio: null, photoUrl: null, isLiving: true },
      { id: "pat_aunt", treeId: "t1", displayName: "Paternal Aunt", birthYear: 1971, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "aunt_inlaw", treeId: "t1", displayName: "Aunt Nadia", birthYear: 1974, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "me", treeId: "t1", displayName: "Me", birthYear: 1998, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "sister", treeId: "t1", displayName: "Sister", birthYear: 2000, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "half_bro_mom", treeId: "t1", displayName: "Half-Brother (Mom)", birthYear: 1992, gender: "male", bio: null, photoUrl: null, isLiving: true },
      { id: "half_sis_dad", treeId: "t1", displayName: "Half-Sister (Dad)", birthYear: 2006, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "cousin", treeId: "t1", displayName: "Cousin Omar", birthYear: 2001, gender: "male", bio: null, photoUrl: null, isLiving: true },
      { id: "cousin_kid", treeId: "t1", displayName: "Little Rayan", birthYear: 2024, gender: "male", bio: null, photoUrl: null, isLiving: true },
    ],
    unions: [
      { id: "u1", treeId: "t1", unionType: "marriage", startYear: 1965, partnerIds: ["gp", "gm"], childIds: ["mom", "uncle"] },
      { id: "u_pat", treeId: "t1", unionType: "marriage", startYear: 1962, partnerIds: ["pat_gp"], childIds: ["dad", "pat_aunt"] },
      { id: "u2", treeId: "t1", unionType: "marriage", startYear: 1995, partnerIds: ["mom", "dad"], childIds: ["me", "sister"] },
      { id: "u_half_m", treeId: "t1", unionType: "marriage", startYear: 1990, partnerIds: ["mom"], childIds: ["half_bro_mom"] },
      { id: "u_half_d", treeId: "t1", unionType: "marriage", startYear: 2005, partnerIds: ["dad"], childIds: ["half_sis_dad"] },
      { id: "u3", treeId: "t1", unionType: "marriage", startYear: 1999, partnerIds: ["uncle", "aunt_inlaw"], childIds: ["cousin"] },
      { id: "u4", treeId: "t1", unionType: "marriage", startYear: 2023, partnerIds: ["cousin"], childIds: ["cousin_kid"] },
    ],
  };
}

describe("computeKinship", () => {
  const graph = buildExtendedFamily();

  it("distinguishes full siblings, half-siblings by side, and maternal/paternal lineages", () => {
    expect(computeKinship(graph, "me", "me")?.label).toBe("Self");
    expect(computeKinship(graph, "me", "mom")?.label).toBe("Parent");
    expect(computeKinship(graph, "me", "sister")?.label).toBe("Sibling");
    expect(computeKinship(graph, "me", "half_bro_mom")?.label).toBe("Half-Sibling (Mom's side)");
    expect(computeKinship(graph, "me", "half_sis_dad")?.label).toBe("Half-Sibling (Dad's side)");
    expect(computeKinship(graph, "me", "gp")?.label).toBe("Maternal Grandparent");
    expect(computeKinship(graph, "me", "pat_gp")?.label).toBe("Paternal Grandparent");
    expect(computeKinship(graph, "me", "uncle")?.label).toBe("Maternal Aunt / Uncle");
    expect(computeKinship(graph, "me", "pat_aunt")?.label).toBe("Paternal Aunt / Uncle");
    expect(computeKinship(graph, "me", "cousin")?.label).toBe("Maternal 1st Cousin");
    expect(computeKinship(graph, "me", "cousin_kid")?.label).toBe("Maternal 1st Cousin once removed");

    const { maternalIds, paternalIds } = computeLineageBuckets(graph, "me");
    expect(maternalIds.has("uncle")).toBe(true);
    expect(maternalIds.has("half_bro_mom")).toBe(true);
    expect(maternalIds.has("pat_aunt")).toBe(false);
    expect(paternalIds.has("pat_aunt")).toBe(true);
    expect(paternalIds.has("half_sis_dad")).toBe(true);
    expect(paternalIds.has("uncle")).toBe(false);
    expect(maternalIds.has("sister")).toBe(true);
    expect(paternalIds.has("sister")).toBe(true);
  });

  it("computes in-law / marriage relations when no blood path exists", () => {
    expect(computeKinship(graph, "uncle", "aunt_inlaw")?.label).toBe("Spouse / Partner");
    expect(computeKinship(graph, "me", "aunt_inlaw")?.label).toBe("Aunt / Uncle (Mom's side)");
  });
});
