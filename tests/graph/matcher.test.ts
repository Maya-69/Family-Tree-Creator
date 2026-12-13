import { describe, expect, it } from "vitest";
import {
  evaluateAnchorMatch,
  jaroWinkler,
  phoneticKey,
  rankMatchCandidates,
} from "@/lib/graph/matcher";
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

  it("blocks auto_link and surfaces all candidates when multiple same-name people lack disambiguators", () => {
    const graph: GraphState = {
      treeId: "t1",
      title: "Family",
      rootPersonId: "p_root",
      persons: [
        { id: "p_root", treeId: "t1", displayName: "Asha", birthYear: 1995, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "p_rohit_1", treeId: "t1", displayName: "Rohit Sharma", birthYear: 1968, gender: "male", bio: null, photoUrl: null, isLiving: true },
        { id: "p_meena", treeId: "t1", displayName: "Meena", birthYear: 1972, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "p_rohit_2", treeId: "t1", displayName: "Rohit Sharma", birthYear: 1998, gender: "male", bio: null, photoUrl: null, isLiving: true },
      ],
      unions: [
        { id: "u1", treeId: "t1", unionType: "marriage", startYear: 1993, partnerIds: ["p_rohit_1", "p_meena"], childIds: [] },
      ],
    };

    // Ambiguous query: only name "Rohit Sharma", no birth year or neighbors -> must NOT auto_link!
    const ambiguousEval = evaluateAnchorMatch(graph, {
      displayName: "Rohit Sharma",
      birthYear: null,
      neighborNames: [],
    });

    expect(ambiguousEval.outcome).toBe("needs_review");
    expect(ambiguousEval.ambiguous).toBe(true);
    expect(ambiguousEval.reviewCandidates.map((c) => c.personId)).toContain("p_rohit_1");
    expect(ambiguousEval.reviewCandidates.map((c) => c.personId)).toContain("p_rohit_2");

    // Disambiguated query: birth year + spouse neighbor cleanly resolves to p_rohit_1
    const clearEval = evaluateAnchorMatch(graph, {
      displayName: "Rohit Sharma",
      birthYear: 1968,
      neighborNames: ["Meena"],
    });

    expect(clearEval.outcome).toBe("auto_link");
    expect(clearEval.ambiguous).toBe(false);
    expect(clearEval.topCandidate?.personId).toBe("p_rohit_1");
  });
});
