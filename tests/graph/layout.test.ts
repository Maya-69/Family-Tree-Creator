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
});
