import { describe, expect, it } from "vitest";
import { buildTreeLayout, PERSON_CARD_WIDTH } from "@/lib/graph/layout";
import type { GraphState } from "@/lib/graph/types";

describe("buildTreeLayout", () => {
  it("places parents above children, spouses side-by-side, and avoids overlaps", async () => {
    const graph: GraphState = {
      treeId: "t1",
      title: "Family",
      rootPersonId: "gp",
      persons: [
        { id: "gp", treeId: "t1", displayName: "Grandpa", birthYear: 1940, gender: "male", bio: null, photoUrl: null, isLiving: false },
        { id: "gm", treeId: "t1", displayName: "Grandma", birthYear: 1944, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "mom", treeId: "t1", displayName: "Mom", birthYear: 1970, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "dad", treeId: "t1", displayName: "Dad", birthYear: 1968, gender: "male", bio: null, photoUrl: null, isLiving: true },
        { id: "uncle", treeId: "t1", displayName: "Uncle", birthYear: 1972, gender: "male", bio: null, photoUrl: null, isLiving: true },
        { id: "me", treeId: "t1", displayName: "Maya", birthYear: 1998, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "bro", treeId: "t1", displayName: "Zayd", birthYear: 2001, gender: "male", bio: null, photoUrl: null, isLiving: true },
      ],
      unions: [
        { id: "u1", treeId: "t1", unionType: "marriage", startYear: 1965, partnerIds: ["gp", "gm"], childIds: ["mom", "uncle"] },
        { id: "u2", treeId: "t1", unionType: "marriage", startYear: 1995, partnerIds: ["mom", "dad"], childIds: ["me", "bro"] },
      ],
    };

    const { nodes, edges } = await buildTreeLayout(graph);
    const pos = new Map(nodes.map((n) => [n.id, n.position]));

    // Spouses share exact Y row and Union sits horizontally between them
    expect(pos.get("gp")!.y).toBe(pos.get("gm")!.y);
    expect(pos.get("mom")!.y).toBe(pos.get("dad")!.y);
    const u1Pos = pos.get("u1")!;
    expect(u1Pos.y).toBeGreaterThan(pos.get("gp")!.y);
    expect(u1Pos.y).toBeLessThan(pos.get("gp")!.y + 88);

    // Strict top-to-bottom generational order
    expect(pos.get("gp")!.y).toBeLessThan(pos.get("mom")!.y);
    expect(pos.get("mom")!.y).toBeLessThan(pos.get("me")!.y);

    // No horizontal overlaps within any generation row
    const personNodes = nodes.filter((n) => n.type === "personNode");
    const byY = new Map<number, number[]>();
    for (const pn of personNodes) {
      const list = byY.get(pn.position.y) ?? [];
      list.push(pn.position.x);
      byY.set(pn.position.y, list);
    }
    for (const xs of byY.values()) {
      xs.sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i++) {
        expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(PERSON_CARD_WIDTH);
      }
    }

    // Marriage edges use left/right handles and child edges use bottom -> top
    const marriageEdge = edges.find((e) => e.target === "u1");
    expect(["left", "right"]).toContain(marriageEdge?.sourceHandle);
    const childEdge = edges.find((e) => e.source === "u2" && e.target === "me");
    expect(childEdge?.sourceHandle).toBe("bottom");
    expect(childEdge?.targetHandle).toBe("top");
  });

  it("aligns siblings, cousins across unbalanced ancestor depths, and great-grandparents on exact levels", async () => {
    const graph: GraphState = {
      treeId: "t2",
      title: "Aligned Levels",
      rootPersonId: "me",
      persons: [
        { id: "ggp", treeId: "t2", displayName: "Great-Grandpa", birthYear: 1915, gender: "male", bio: null, photoUrl: null, isLiving: false },
        { id: "gp", treeId: "t2", displayName: "Grandpa", birthYear: 1942, gender: "male", bio: null, photoUrl: null, isLiving: false },
        { id: "great_uncle", treeId: "t2", displayName: "Great-Uncle", birthYear: 1945, gender: "male", bio: null, photoUrl: null, isLiving: false },
        { id: "mom", treeId: "t2", displayName: "Mom", birthYear: 1970, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "mom_cousin", treeId: "t2", displayName: "Mom's Cousin", birthYear: 1972, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "me", treeId: "t2", displayName: "Me", birthYear: 1998, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "sis1", treeId: "t2", displayName: "Sister 1", birthYear: 2000, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "sis2", treeId: "t2", displayName: "Sister 2", birthYear: 2002, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "cousin_kid", treeId: "t2", displayName: "Cousin's Kid", birthYear: 2001, gender: "male", bio: null, photoUrl: null, isLiving: true },
        { id: "my_kid", treeId: "t2", displayName: "My Kid", birthYear: 2025, gender: "male", bio: null, photoUrl: null, isLiving: true },
      ],
      unions: [
        // Great-Grandpa only linked directly above Grandpa, while Great-Uncle is Grandpa's sibling via empty-parent union
        { id: "u_ggp", treeId: "t2", unionType: "marriage", startYear: 1940, partnerIds: ["ggp"], childIds: ["gp"] },
        { id: "u_gp_sibs", treeId: "t2", unionType: "unknown", startYear: null, partnerIds: [], childIds: ["gp", "great_uncle"] },
        { id: "u_gp", treeId: "t2", unionType: "marriage", startYear: 1968, partnerIds: ["gp"], childIds: ["mom"] },
        { id: "u_gu", treeId: "t2", unionType: "marriage", startYear: 1970, partnerIds: ["great_uncle"], childIds: ["mom_cousin"] },
        { id: "u_mom", treeId: "t2", unionType: "marriage", startYear: 1996, partnerIds: ["mom"], childIds: ["me", "sis1", "sis2"] },
        { id: "u_mc", treeId: "t2", unionType: "marriage", startYear: 1999, partnerIds: ["mom_cousin"], childIds: ["cousin_kid"] },
        { id: "u_me", treeId: "t2", unionType: "marriage", startYear: 2024, partnerIds: ["me"], childIds: ["my_kid"] },
      ],
    };

    const { nodes } = await buildTreeLayout(graph, { meId: "me" });
    const y = new Map(nodes.map((n) => [n.id, n.position.y]));

    // Great-Grandpa at top, Grandpa & Great-Uncle on next level
    expect(y.get("ggp")!).toBeLessThan(y.get("gp")!);
    expect(y.get("gp")).toBe(y.get("great_uncle"));

    // Mom and Mom's Cousin align on the exact same level
    expect(y.get("mom")).toBe(y.get("mom_cousin"));
    expect(y.get("gp")!).toBeLessThan(y.get("mom")!);

    // Me, Sister 1, Sister 2, and Mom's Cousin's Kid all align on the exact same level
    expect(y.get("me")).toBe(y.get("sis1"));
    expect(y.get("me")).toBe(y.get("sis2"));
    expect(y.get("me")).toBe(y.get("cousin_kid"));
    expect(y.get("mom")!).toBeLessThan(y.get("me")!);

    // My Kid sits strictly below our level
    expect(y.get("me")!).toBeLessThan(y.get("my_kid")!);
  });
});
