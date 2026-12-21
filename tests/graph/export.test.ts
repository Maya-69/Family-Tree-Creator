import { describe, expect, it } from "vitest";
import { buildGedcom, buildTreeSvg } from "@/lib/graph/export";
import { buildTreeLayout } from "@/lib/graph/layout";
import type { GraphState } from "@/lib/graph/types";

const sampleGraph: GraphState = {
  treeId: "t_exp",
  title: "Arthur & Martha <Family>",
  rootPersonId: "p1",
  persons: [
    {
      id: "p1",
      treeId: "t_exp",
      displayName: "Arthur Pendelton",
      birthYear: 1940,
      deathYear: 2018,
      gender: "male",
      bio: "Carpenter & storyteller",
      photoUrl: null,
      isLiving: false,
    },
    {
      id: "p2",
      treeId: "t_exp",
      displayName: "Martha Pendelton",
      birthYear: 1944,
      gender: "female",
      bio: null,
      photoUrl: null,
      isLiving: true,
    },
    {
      id: "p3",
      treeId: "t_exp",
      displayName: "John Pendelton",
      birthYear: 1970,
      gender: "male",
      bio: null,
      photoUrl: null,
      isLiving: true,
    },
  ],
  unions: [
    {
      id: "u1",
      treeId: "t_exp",
      unionType: "marriage",
      startYear: 1965,
      partnerIds: ["p1", "p2"],
      childIds: ["p3"],
    },
  ],
};

describe("Phase 7 exports", () => {
  it("generates XSS-safe SVG in both tile and organic parchment themes", async () => {
    const layout = await buildTreeLayout(sampleGraph);
    const tileSvg = buildTreeSvg(sampleGraph.title, layout.nodes, layout.edges, {
      theme: "tile",
    });
    expect(tileSvg.startsWith("<svg ")).toBe(true);
    expect(tileSvg).toContain("Arthur &amp; Martha &lt;Family&gt;");
    expect(tileSvg).toContain("1940–2018");
    expect(tileSvg).toContain("#faf8f3");

    const organicSvg = buildTreeSvg(sampleGraph.title, layout.nodes, layout.edges, {
      theme: "organic",
    });
    expect(organicSvg).toContain("#f4ebd6");
    expect(organicSvg).toContain("Georgia");
  });

  it("generates valid GEDCOM 5.5.1 records with INDI, FAM, dates, and TRLR", () => {
    const ged = buildGedcom(sampleGraph);
    expect(ged).toContain("0 HEAD");
    expect(ged).toContain("2 VERS 5.5.1");
    expect(ged).toContain("1 NAME Arthur /Pendelton/");
    expect(ged).toContain("1 DEAT Y");
    expect(ged).toContain("2 DATE 2018");
    expect(ged).toContain("1 MARR");
    expect(ged).toContain("2 DATE 1965");
    expect(ged).toContain("1 HUSB @I1@");
    expect(ged).toContain("1 WIFE @I2@");
    expect(ged).toContain("1 CHIL @I3@");
    expect(ged.trim().endsWith("0 TRLR")).toBe(true);
  });
});
