import { describe, expect, it } from "vitest";
import { buildTreeLayout, TILE_WIDTH } from "@/lib/graph/layout";
import {
  BILATERAL_COLORS,
  computeBilateralPartition,
} from "@/lib/graph/lineage-partition";
import type { GraphState } from "@/lib/graph/types";

describe("bilateral Dad-Left / Mom-Right lineage partition", () => {
  const familyGraph: GraphState = {
    treeId: "t_bi",
    title: "Bilateral Family",
    rootPersonId: "me",
    persons: [
      { id: "dada", treeId: "t_bi", displayName: "Dada", birthYear: 1940, gender: "male", bio: null, photoUrl: null, isLiving: false },
      { id: "dadi", treeId: "t_bi", displayName: "Dadi", birthYear: 1944, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "nana", treeId: "t_bi", displayName: "Nana", birthYear: 1942, gender: "male", bio: null, photoUrl: null, isLiving: false },
      { id: "nani", treeId: "t_bi", displayName: "Nani", birthYear: 1946, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "chacha", treeId: "t_bi", displayName: "Chacha", birthYear: 1971, gender: "male", bio: null, photoUrl: null, isLiving: true },
      { id: "dad", treeId: "t_bi", displayName: "Dad", birthYear: 1968, gender: "male", bio: null, photoUrl: null, isLiving: true },
      { id: "mom", treeId: "t_bi", displayName: "Mom", birthYear: 1970, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "mama", treeId: "t_bi", displayName: "Mama", birthYear: 1973, gender: "male", bio: null, photoUrl: null, isLiving: true },
      { id: "pat_cousin", treeId: "t_bi", displayName: "Pat Cousin", birthYear: 1999, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "me", treeId: "t_bi", displayName: "Me", birthYear: 1996, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "sis", treeId: "t_bi", displayName: "Sister", birthYear: 1998, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "mat_cousin", treeId: "t_bi", displayName: "Mat Cousin", birthYear: 2001, gender: "male", bio: null, photoUrl: null, isLiving: true },
      { id: "mat_half", treeId: "t_bi", displayName: "Mat Half Bro", birthYear: 1990, gender: "male", bio: null, photoUrl: null, isLiving: true },
    ],
    unions: [
      { id: "u_pat_gp", treeId: "t_bi", unionType: "marriage", startYear: 1965, partnerIds: ["dada", "dadi"], childIds: ["chacha", "dad"] },
      { id: "u_mat_gp", treeId: "t_bi", unionType: "marriage", startYear: 1967, partnerIds: ["nana", "nani"], childIds: ["mom", "mama"] },
      { id: "u_chacha", treeId: "t_bi", unionType: "marriage", startYear: 1996, partnerIds: ["chacha"], childIds: ["pat_cousin"] },
      { id: "u_parents", treeId: "t_bi", unionType: "marriage", startYear: 1994, partnerIds: ["mom", "dad"], childIds: ["me", "sis"] },
      { id: "u_mama", treeId: "t_bi", unionType: "marriage", startYear: 1998, partnerIds: ["mama"], childIds: ["mat_cousin"] },
      { id: "u_mom_half", treeId: "t_bi", unionType: "marriage", startYear: 1989, partnerIds: ["mom"], childIds: ["mat_half"] },
    ],
  };

  it("classifies Dad's side, Core, and Mom's side with distinct colors and sides", () => {
    const part = computeBilateralPartition(familyGraph, "me");

    expect(part.sides.get("dad")).toBe("paternal");
    expect(part.sides.get("dada")).toBe("paternal");
    expect(part.sides.get("chacha")).toBe("paternal");
    expect(part.sides.get("pat_cousin")).toBe("paternal");
    expect(part.colors.get("chacha")).toBe(BILATERAL_COLORS.paternal);

    expect(part.sides.get("me")).toBe("core");
    expect(part.sides.get("sis")).toBe("core");
    expect(part.colors.get("me")).toBe(BILATERAL_COLORS.core);

    expect(part.sides.get("mom")).toBe("maternal");
    expect(part.sides.get("nana")).toBe("maternal");
    expect(part.sides.get("mama")).toBe("maternal");
    expect(part.sides.get("mat_cousin")).toBe("maternal");
    expect(part.sides.get("mat_half")).toBe("maternal");
    expect(part.colors.get("mama")).toBe(BILATERAL_COLORS.maternal);
  });

  it("places Dad + Dad's branch strictly LEFT and Mom + Mom's branch strictly RIGHT in Tile Grid", async () => {
    const layout = await buildTreeLayout(familyGraph, {
      bilateralAnchorId: "me",
    });

    const x = new Map(layout.nodes.map((n) => [n.id, n.position.x]));

    // Couple order: Dad on Left, Mom on Right (even though union partnerIds listed ["mom", "dad"])
    expect(x.get("dad")!).toBeLessThan(x.get("mom")!);
    expect(x.get("mom")! - x.get("dad")!).toBe(TILE_WIDTH);

    // Paternal branch sits strictly to the left of Dad/Mom
    expect(x.get("chacha")!).toBeLessThan(x.get("dad")!);
    expect(x.get("dada")!).toBeLessThan(x.get("nana")!);
    expect(x.get("pat_cousin")!).toBeLessThan(x.get("me")!);

    // Maternal branch sits strictly to the right of Mom
    expect(x.get("mama")!).toBeGreaterThan(x.get("mom")!);
    expect(x.get("mat_cousin")!).toBeGreaterThan(x.get("sis")!);
    expect(x.get("mat_half")!).toBeGreaterThan(x.get("sis")!);
  });
});
