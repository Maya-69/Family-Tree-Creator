import { describe, expect, it } from "vitest";
import { connectRelation } from "@/lib/graph/components";
import {
  buildTreeLayout,
  computeViewportConfig,
  PERSON_CARD_WIDTH,
  TILE_HEIGHT,
  TILE_WIDTH,
} from "@/lib/graph/layout";
import {
  buildCardObstacles,
  segmentHitsBox,
  type Waypoint,
} from "@/lib/graph/tile-router";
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

  it("elastically expands horizontally on added siblings and vertically on added grandparents without colliding wires or cards", async () => {
    let graph: GraphState = {
      treeId: "t3",
      title: "Elastic Expansion",
      rootPersonId: "dad",
      persons: [
        { id: "dad", treeId: "t3", displayName: "Dad", birthYear: 1968, gender: "male", bio: null, photoUrl: null, isLiving: true },
        { id: "mom", treeId: "t3", displayName: "Mom", birthYear: 1970, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "uncle", treeId: "t3", displayName: "Uncle", birthYear: 1972, gender: "male", bio: null, photoUrl: null, isLiving: true },
        { id: "c1", treeId: "t3", displayName: "Cousin 1", birthYear: 2000, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "k1", treeId: "t3", displayName: "Child 1", birthYear: 1998, gender: "male", bio: null, photoUrl: null, isLiving: true },
      ],
      unions: [
        { id: "u_sibs", treeId: "t3", unionType: "unknown", startYear: null, partnerIds: [], childIds: ["dad", "uncle"] },
        { id: "u_dm", treeId: "t3", unionType: "marriage", startYear: 1995, partnerIds: ["dad", "mom"], childIds: ["k1"] },
        { id: "u_unc", treeId: "t3", unionType: "marriage", startYear: 1997, partnerIds: ["uncle"], childIds: ["c1"] },
      ],
    };

    const before = await buildTreeLayout(graph);
    const beforeDadY = before.nodes.find((n) => n.id === "dad")!.position.y;

    graph = connectRelation(
      {
        ...graph,
        persons: [
          ...graph.persons,
          { id: "k2", treeId: "t3", displayName: "Child 2", birthYear: 2001, gender: "female", bio: null, photoUrl: null, isLiving: true },
          { id: "k3", treeId: "t3", displayName: "Child 3", birthYear: 2004, gender: "male", bio: null, photoUrl: null, isLiving: true },
          { id: "gp", treeId: "t3", displayName: "Grandpa", birthYear: 1940, gender: "male", bio: null, photoUrl: null, isLiving: false },
        ],
      },
      "k2",
      "dad",
      "child_of_anchor"
    );
    graph = connectRelation(graph, "k3", "dad", "child_of_anchor");
    graph = connectRelation(graph, "gp", "dad", "parent_of_anchor");
    // Multi-generation skip edge Grandpa -> Child 1 (passing row of Dad/Mom/Uncle)
    graph.unions.push({
      id: "u_skip",
      treeId: "t3",
      unionType: "unknown",
      startYear: null,
      partnerIds: ["gp"],
      childIds: ["k1"],
    });

    const after = await buildTreeLayout(graph);
    const afterDadY = after.nodes.find((n) => n.id === "dad")!.position.y;
    const afterGpY = after.nodes.find((n) => n.id === "gp")!.position.y;

    expect(afterGpY).toBeLessThan(afterDadY);
    expect(afterDadY - beforeDadY).toBeGreaterThanOrEqual(TILE_HEIGHT);

    const personNodes = after.nodes.filter((n) => n.type === "personNode");
    const posMap = new Map(personNodes.map((n) => [n.id, n.position]));
    const byY = new Map<number, number[]>();
    for (const pn of personNodes) {
      const xs = byY.get(pn.position.y) ?? [];
      xs.push(pn.position.x);
      byY.set(pn.position.y, xs);
    }
    for (const xs of byY.values()) {
      xs.sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i++) {
        expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(TILE_WIDTH);
      }
    }

    // Strict obstacle-avoidance: NO wire segment intersects any non-endpoint card box
    const obstacles = buildCardObstacles(posMap);
    for (const edge of after.edges) {
      const waypoints = (edge.data as { waypoints?: Waypoint[] } | undefined)?.waypoints;
      expect(waypoints).toBeDefined();
      const ignored = new Set([edge.source, edge.target]);
      for (let i = 0; i < (waypoints?.length ?? 0) - 1; i++) {
        for (const box of obstacles) {
          if (ignored.has(box.id)) continue;
          expect(segmentHitsBox(waypoints![i], waypoints![i + 1], box)).toBe(false);
        }
      }
    }
  });

  it("keeps multi-root shared children compact and separates parallel parent bus lines when separateLines=true", async () => {
    const graph: GraphState = {
      treeId: "t4",
      title: "Multi Root Wire Lanes",
      rootPersonId: "dad",
      persons: [
        { id: "gp1", treeId: "t4", displayName: "Grandpa", birthYear: 1940, gender: "male", bio: null, photoUrl: null, isLiving: false },
        { id: "gp2", treeId: "t4", displayName: "Grandma", birthYear: 1942, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "dad", treeId: "t4", displayName: "Dad", birthYear: 1968, gender: "male", bio: null, photoUrl: null, isLiving: true },
        { id: "uncle", treeId: "t4", displayName: "Uncle", birthYear: 1971, gender: "male", bio: null, photoUrl: null, isLiving: true },
        { id: "half_sib", treeId: "t4", displayName: "Half Sibling", birthYear: 1976, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "k1", treeId: "t4", displayName: "Child 1", birthYear: 1995, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "k2", treeId: "t4", displayName: "Child 2", birthYear: 1998, gender: "male", bio: null, photoUrl: null, isLiving: true },
      ],
      unions: [
        { id: "u_gp1", treeId: "t4", unionType: "marriage", startYear: 1966, partnerIds: ["gp1"], childIds: ["dad", "uncle"] },
        { id: "u_gp2", treeId: "t4", unionType: "marriage", startYear: 1975, partnerIds: ["gp2"], childIds: ["dad", "half_sib"] },
        { id: "u_dad", treeId: "t4", unionType: "marriage", startYear: 1994, partnerIds: ["dad"], childIds: ["k1", "k2"] },
      ],
    };

    const sep = await buildTreeLayout(graph, { separateLines: true });
    const halfX = sep.nodes.find((n) => n.id === "half_sib")!.position.x;
    const uncleX = sep.nodes.find((n) => n.id === "uncle")!.position.x;
    // Half sibling stays tightly next to Uncle instead of jumping multiple empty columns away
    expect(Math.abs(halfX - uncleX)).toBeLessThanOrEqual(TILE_WIDTH * 2);

    const gp1Bus = (sep.edges.find((e) => e.id === "e_u_gp1_dad")?.data as { waypoints?: Waypoint[] })?.waypoints;
    const gp2Bus = (sep.edges.find((e) => e.id === "e_u_gp2_dad")?.data as { waypoints?: Waypoint[] })?.waypoints;
    expect(gp1Bus && gp2Bus).toBeTruthy();
    expect(gp1Bus!.length).toBeGreaterThanOrEqual(4);
    expect(gp2Bus!.length).toBeGreaterThanOrEqual(4);
    // Separated horizontal rail Y coordinates must be distinct
    expect(gp1Bus![1].y).not.toBe(gp2Bus![1].y);

    const compact = await buildTreeLayout(graph, { separateLines: false });
    const c1 = (compact.edges.find((e) => e.id === "e_u_gp1_dad")?.data as { waypoints?: Waypoint[] })?.waypoints;
    const c2 = (compact.edges.find((e) => e.id === "e_u_gp2_dad")?.data as { waypoints?: Waypoint[] })?.waypoints;
    expect(c1![1].y).toBe(c2![1].y);
  });

  it("applies admin nodePositionOverrides, edgeWaypointOverrides, and canEditWires cleanly", async () => {
    const graph: GraphState = {
      treeId: "t5",
      title: "Admin Overrides",
      rootPersonId: "dad",
      persons: [
        { id: "dad", treeId: "t5", displayName: "Dad", birthYear: 1968, gender: "male", bio: null, photoUrl: null, isLiving: true },
        { id: "mom", treeId: "t5", displayName: "Mom", birthYear: 1970, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "k1", treeId: "t5", displayName: "Kid", birthYear: 1998, gender: "female", bio: null, photoUrl: null, isLiving: true },
      ],
      unions: [
        { id: "u_dm", treeId: "t5", unionType: "marriage", startYear: 1995, partnerIds: ["dad", "mom"], childIds: ["k1"] },
      ],
    };

    const customWaypoints: Waypoint[] = [
      { x: 160, y: 120 },
      { x: 160, y: 240 },
      { x: 320, y: 240 },
      { x: 320, y: 312 },
    ];

    const adminLayout = await buildTreeLayout(graph, {
      nodePositionOverrides: { mom: { x: 480, y: 144 } },
      edgeWaypointOverrides: { e_u_dm_k1: customWaypoints },
      canEditWires: true,
    });

    const momNode = adminLayout.nodes.find((n) => n.id === "mom")!;
    const unionNode = adminLayout.nodes.find((n) => n.id === "u_dm")!;
    expect(momNode.position).toEqual({ x: 480, y: 144 });
    expect(unionNode.draggable).toBe(false);

    // Partner wire to moved Mom (offset Y) must use orthogonal dogleg (>=4 waypoints)
    const momWire = adminLayout.edges.find((e) => e.id === "e_mom_u_dm");
    const momWps = (momWire?.data as { waypoints?: Waypoint[]; canEditWires?: boolean } | undefined);
    expect(momWps?.canEditWires).toBe(true);
    expect(momWps?.waypoints?.length).toBeGreaterThanOrEqual(4);

    // Child wire uses the admin custom waypoints and marks hasCustomWaypoints=true
    const kidWire = adminLayout.edges.find((e) => e.id === "e_u_dm_k1");
    const kidData = kidWire?.data as {
      waypoints?: Waypoint[];
      hasCustomWaypoints?: boolean;
      canEditWires?: boolean;
    };
    expect(kidData.waypoints).toEqual(customWaypoints);
    expect(kidData.hasCustomWaypoints).toBe(true);
    expect(kidData.canEditWires).toBe(true);

    // Viewer/Contributor gets exact same custom geometry with canEditWires=false
    const viewerLayout = await buildTreeLayout(graph, {
      nodePositionOverrides: { mom: { x: 480, y: 144 } },
      edgeWaypointOverrides: { e_u_dm_k1: customWaypoints },
      canEditWires: false,
    });
    const viewerKidData = viewerLayout.edges.find((e) => e.id === "e_u_dm_k1")?.data as {
      canEditWires?: boolean;
      hasCustomWaypoints?: boolean;
    };
    expect(viewerKidData.canEditWires).toBe(false);
    expect(viewerKidData.hasCustomWaypoints).toBe(true);
  });

  it("computes bounded translateExtent and safe minZoom floor for small and large trees", () => {
    const small = computeViewportConfig([
      { type: "personNode", position: { x: 32, y: 52 } },
      { type: "personNode", position: { x: 292, y: 52 } },
    ]);
    expect(small.minZoom).toBe(0.35);
    expect(small.maxZoom).toBe(1.8);
    expect(small.translateExtent[0][0]).toBeLessThan(32);
    expect(small.translateExtent[1][0]).toBeGreaterThan(292 + PERSON_CARD_WIDTH);

    const huge = computeViewportConfig([
      { type: "personNode", position: { x: -2000, y: 0 } },
      { type: "personNode", position: { x: 2500, y: 1200 } },
    ]);
    expect(huge.minZoom).toBeGreaterThanOrEqual(0.15);
    expect(huge.minZoom).toBeLessThan(0.35);
    expect(huge.translateExtent[0][0]).toBe(-2280);
    expect(huge.translateExtent[1][0]).toBe(2780 + PERSON_CARD_WIDTH);
  });

  it("allocates distinct non-wrapping horizontal rail Y tracks for >5 parallel unions in the same row", async () => {
    const persons = Array.from({ length: 6 }).flatMap((_, i) => [
      { id: `p_${i}`, treeId: "t6", displayName: `Parent ${i}`, birthYear: 1960 + i, gender: "unspecified" as const, bio: null, photoUrl: null, isLiving: true },
      { id: `c_${i}`, treeId: "t6", displayName: `Child ${i}`, birthYear: 1990 + i, gender: "unspecified" as const, bio: null, photoUrl: null, isLiving: true },
    ]);
    // Every parent connects to BOTH its own child and the next child so all 6 unions emit horizontal crossing rails
    const unions = Array.from({ length: 6 }).map((_, i) => ({
      id: `u_${i}`,
      treeId: "t6",
      unionType: "marriage" as const,
      startYear: 1985 + i,
      partnerIds: [`p_${i}`],
      childIds: [`c_${i}`, `c_${(i + 1) % 6}`],
    }));
    const graph: GraphState = {
      treeId: "t6",
      title: "Dense Row Corridors",
      rootPersonId: "p_0",
      persons,
      unions,
    };

    const { edges, nodes } = await buildTreeLayout(graph, { separateLines: true });
    const railYs = new Set<number>();
    for (let i = 0; i < 6; i++) {
      const eA = edges.find((e) => e.id === `e_u_${i}_c_${i}`);
      const eB = edges.find((e) => e.id === `e_u_${i}_c_${(i + 1) % 6}`);
      const wA = (eA?.data as { waypoints?: Waypoint[] } | undefined)?.waypoints;
      const wB = (eB?.data as { waypoints?: Waypoint[] } | undefined)?.waypoints;
      const multi = wB && wB.length >= 4 ? wB : wA;
      expect(multi && multi.length >= 4).toBe(true);
      railYs.add(Math.round(multi![1].y));
    }
    // All 6 parallel unions must get distinct rail Y values (no % 4 wrap collision!)
    expect(railYs.size).toBe(6);

    // Zero wire segments intersect non-endpoint card boxes
    const posMap = new Map(
      nodes.filter((n) => n.type === "personNode").map((n) => [n.id, n.position])
    );
    const obstacles = buildCardObstacles(posMap);
    for (const edge of edges) {
      const wps = (edge.data as { waypoints?: Waypoint[] } | undefined)?.waypoints ?? [];
      const ignored = new Set([edge.source, edge.target]);
      for (let i = 0; i < wps.length - 1; i++) {
        for (const box of obstacles) {
          if (ignored.has(box.id)) continue;
          expect(segmentHitsBox(wps[i], wps[i + 1], box)).toBe(false);
        }
      }
    }
  });

  it("keeps unionNode hubs centered between custom-dragged partner cards", async () => {
    const graph: GraphState = {
      treeId: "t7",
      title: "Dragged Union Alignment",
      rootPersonId: "dad",
      persons: [
        { id: "dad", treeId: "t7", displayName: "Dad", birthYear: 1968, gender: "male", bio: null, photoUrl: null, isLiving: true },
        { id: "mom", treeId: "t7", displayName: "Mom", birthYear: 1970, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "k1", treeId: "t7", displayName: "Kid", birthYear: 1998, gender: "female", bio: null, photoUrl: null, isLiving: true },
      ],
      unions: [
        { id: "u_dm", treeId: "t7", unionType: "marriage", startYear: 1995, partnerIds: ["dad", "mom"], childIds: ["k1"] },
      ],
    };

    const { nodes } = await buildTreeLayout(graph, {
      nodePositionOverrides: {
        dad: { x: 100, y: 100 },
        mom: { x: 420, y: 120 },
      },
      canEditWires: true,
    });
    const unionPos = nodes.find((n) => n.id === "u_dm")!.position;
    // Expected horizontal midpoint between right edge of Dad (296) and left edge of Mom (420) = 358 -> -9 hub radius = 349
    expect(Math.round(unionPos.x)).toBe(349);
    // Expected vertical midpoint between card centers (154) -> -9 hub radius = 145
    expect(Math.round(unionPos.y)).toBe(145);
  });
});
