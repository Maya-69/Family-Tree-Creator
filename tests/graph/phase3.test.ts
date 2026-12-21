import { describe, expect, it } from "vitest";
import { reassignChildToUnion, unlinkRelation } from "@/lib/graph/components";
import type { GraphState } from "@/lib/graph/types";

function makeGraph(): GraphState {
  return {
    treeId: "t1",
    title: "Test",
    rootPersonId: "p1",
    persons: [
      { id: "p1", treeId: "t1", displayName: "Dad", birthYear: 1970, gender: "male", bio: null, photoUrl: null, isLiving: true },
      { id: "p2", treeId: "t1", displayName: "Mom1", birthYear: 1972, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "p3", treeId: "t1", displayName: "Mom2", birthYear: 1976, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "c1", treeId: "t1", displayName: "Child1", birthYear: 1998, gender: "unspecified", bio: null, photoUrl: null, isLiving: true },
    ],
    unions: [
      { id: "u1", treeId: "t1", unionType: "marriage", startYear: 1995, partnerIds: ["p1", "p2"], childIds: ["c1"] },
      { id: "u2", treeId: "t1", unionType: "marriage", startYear: 2005, partnerIds: ["p1", "p3"], childIds: [] },
    ],
  };
}

describe("Phase 3 graph relations", () => {
  it("reassigns a child between parent unions without deleting nodes", () => {
    const moved = reassignChildToUnion(makeGraph(), "c1", "p1", "u2");
    expect(moved.persons).toHaveLength(4);
    expect(moved.unions.find((u) => u.id === "u1")?.childIds).toEqual([]);
    expect(moved.unions.find((u) => u.id === "u2")?.childIds).toEqual(["c1"]);
  });

  it("moves a child to a new solo union for different-partner half-siblings", () => {
    const moved = reassignChildToUnion(makeGraph(), "c1", "p1", "new_solo");
    expect(moved.unions).toHaveLength(3);
    const solo = moved.unions.find((u) => u.childIds.includes("c1"));
    expect(solo?.partnerIds).toEqual(["p1"]);
  });

  it("unlinks a single parent without removing the other parent or deleting nodes", () => {
    const next = unlinkRelation(makeGraph(), "c1", "p2", "parent");
    expect(next.persons).toHaveLength(4);
    const childUnion = next.unions.find((u) => u.childIds.includes("c1"));
    expect(childUnion?.partnerIds).toEqual(["p1"]);
  });

  it("unlinks a partner while keeping existing parent-child membership intact", () => {
    const next = unlinkRelation(makeGraph(), "p1", "p2", "partner");
    expect(next.persons).toHaveLength(4);
    const u1 = next.unions.find((u) => u.id === "u1");
    expect(u1?.partnerIds).toEqual(["p1"]);
    expect(u1?.childIds).toEqual(["c1"]);
  });

  it("throws when unlinking a non-existent edge", () => {
    expect(() => unlinkRelation(makeGraph(), "c1", "p3", "parent")).toThrow(
      "No matching relationship found to unlink."
    );
  });
});
