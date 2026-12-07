import { describe, expect, it } from "vitest";
import { jaroWinkler, phoneticKey, rankMatchCandidates } from "@/lib/graph/matcher";
import type { GraphState } from "@/lib/graph/types";

describe("matcher", () => {
  it("matches phonetic spelling variants strongly", () => {
    expect(phoneticKey("Mohammed")).toBe(phoneticKey("Muhammad"));
    expect(phoneticKey("Tariq")).toBe(phoneticKey("Tarik"));
    expect(jaroWinkler("Sara", "Sarah")).toBeGreaterThan(0.9);
  });

  it("ranks candidates with neighbor overlap and enforces generation guardrail", () => {
    const graph: GraphState = {
      treeId: "t1",
      title: "Family",
      rootPersonId: "p1",
      persons: [
        { id: "p1", treeId: "t1", displayName: "Ibrahim Khan", birthYear: 1942, gender: "male", bio: null, photoUrl: null, isLiving: false },
        { id: "p2", treeId: "t1", displayName: "Fatima Khan", birthYear: 1946, gender: "female", bio: null, photoUrl: null, isLiving: false },
        { id: "p3", treeId: "t1", displayName: "Ibrahim Khan", birthYear: 2005, gender: "male", bio: null, photoUrl: null, isLiving: true },
      ],
      unions: [
        { id: "u1", treeId: "t1", unionType: "marriage", startYear: 1966, partnerIds: ["p1", "p2"], childIds: [] },
      ],
    };

    const results = rankMatchCandidates(graph, {
      displayName: "Ibrahim Khan",
      birthYear: 1943,
      neighborNames: ["Fatima Khan"],
    });

    expect(results[0].personId).toBe("p1");
    expect(results[0].tier).toBe("auto_link");
    // The 2005 grandson with same name must NOT auto-link due to >18y age gap guardrail
    const grandson = results.find((r) => r.personId === "p3");
    expect(grandson?.tier).not.toBe("auto_link");
  });
});
