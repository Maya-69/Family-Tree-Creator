import { describe, expect, it } from "vitest";
import {
  describePersonContext,
  formatPersonOptionLabel,
  getDuplicateNameSet,
  isUnnamedNode,
  resolveDisplayTitle,
} from "@/lib/graph/labels";
import type { GraphState } from "@/lib/graph/types";

describe("person context & same-name disambiguation", () => {
  const graph: GraphState = {
    treeId: "t1",
    title: "Sharma Family",
    rootPersonId: "p_me",
    persons: [
      { id: "p_dad", treeId: "t1", displayName: "Rajesh", birthYear: 1965, gender: "male", bio: null, photoUrl: null, isLiving: true },
      { id: "p_mom", treeId: "t1", displayName: "Sunita", birthYear: 1968, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "p_me", treeId: "t1", displayName: "Meera", birthYear: 1995, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "p_rohit_pat", treeId: "t1", displayName: "Rohit", birthYear: 1998, gender: "male", bio: null, photoUrl: null, isLiving: true },
      { id: "p_mama", treeId: "t1", displayName: "Anil", birthYear: 1970, gender: "male", bio: null, photoUrl: null, isLiving: true },
      { id: "p_nana", treeId: "t1", displayName: "Mohan", birthYear: 1940, gender: "male", bio: null, photoUrl: null, isLiving: false },
      { id: "p_rohit_mat", treeId: "t1", displayName: "Rohit", birthYear: 1962, gender: "male", bio: null, photoUrl: null, isLiving: true },
      { id: "p_neha", treeId: "t1", displayName: "Neha", birthYear: 1966, gender: "female", bio: null, photoUrl: null, isLiving: true },
    ],
    unions: [
      { id: "u_parents", treeId: "t1", unionType: "marriage", startYear: 1990, partnerIds: ["p_dad", "p_mom"], childIds: ["p_me", "p_rohit_pat"] },
      { id: "u_nana", treeId: "t1", unionType: "marriage", startYear: 1960, partnerIds: ["p_nana"], childIds: ["p_mom", "p_mama"] },
      { id: "u_rohit_mat", treeId: "t1", unionType: "marriage", startYear: 1988, partnerIds: ["p_rohit_mat", "p_neha"], childIds: ["p_nana_child"] },
    ],
  };

  it("detects normalized duplicate names while ignoring placeholders", () => {
    const dups = getDuplicateNameSet(graph.persons);
    expect(dups.has("rohit")).toBe(true);
    expect(dups.has("meera")).toBe(false);
  });

  it("generates distinguishing relation + side + birth context for same-name members", () => {
    const rohitPat = graph.persons.find((p) => p.id === "p_rohit_pat")!;
    const rohitMat = graph.persons.find((p) => p.id === "p_rohit_mat")!;

    const ctx1 = describePersonContext(graph, rohitPat, "p_me");
    expect(ctx1.relationText).toBe("Son of Rajesh & Sunita");
    expect(ctx1.birthText).toBe("b. 1998");
    expect(ctx1.fullContext).toContain("Son of Rajesh & Sunita");

    const ctx2 = describePersonContext(graph, rohitMat, "p_me");
    expect(ctx2.relationText).toBe("Husband of Neha");
    expect(formatPersonOptionLabel(graph, rohitMat, "p_me")).toContain("Husband of Neha");
  });

  it("dynamically labels blank / unnamed nodes from their immediate family relations in EN, HI, and MR", () => {
    const blankGraph: GraphState = {
      treeId: "t2",
      title: "Blank Leaf Test",
      rootPersonId: "p_meena",
      persons: [
        { id: "p_meena", treeId: "t2", displayName: "Meena", birthYear: 1972, gender: "female", bio: null, photoUrl: null, isLiving: true },
        { id: "p_blank_son", treeId: "t2", displayName: "", birthYear: null, gender: "male", bio: null, photoUrl: null, isLiving: true, isPlaceholder: true },
        { id: "p_rohit", treeId: "t2", displayName: "Rohit", birthYear: 1998, gender: "male", bio: null, photoUrl: null, isLiving: true },
        { id: "p_blank_bro", treeId: "t2", displayName: "Unknown Sibling", birthYear: null, gender: "male", bio: null, photoUrl: null, isLiving: true, isPlaceholder: true },
        { id: "p_bridge", treeId: "t2", displayName: "Great-Uncle Yusuf", birthYear: null, gender: "male", bio: null, photoUrl: null, isLiving: true, isPlaceholder: true },
      ],
      unions: [
        { id: "u1", treeId: "t2", unionType: "unknown", startYear: null, partnerIds: ["p_meena"], childIds: ["p_blank_son"] },
        { id: "u2", treeId: "t2", unionType: "unknown", startYear: null, partnerIds: [], childIds: ["p_rohit", "p_blank_bro"] },
      ],
    };

    const blankSon = blankGraph.persons.find((p) => p.id === "p_blank_son")!;
    const blankBro = blankGraph.persons.find((p) => p.id === "p_blank_bro")!;
    const namedBridge = blankGraph.persons.find((p) => p.id === "p_bridge")!;

    expect(isUnnamedNode(blankSon)).toBe(true);
    expect(isUnnamedNode(blankBro)).toBe(true);
    expect(isUnnamedNode(namedBridge)).toBe(false);

    expect(resolveDisplayTitle(blankGraph, blankSon, "en")).toBe("Son of Meena");
    expect(resolveDisplayTitle(blankGraph, blankSon, "hi")).toBe("Meena का बेटा");
    expect(resolveDisplayTitle(blankGraph, blankSon, "mr")).toBe("Meena चा मुलगा");

    expect(resolveDisplayTitle(blankGraph, blankBro, "en")).toBe("Brother of Rohit");
    expect(resolveDisplayTitle(blankGraph, namedBridge, "en")).toBe("Great-Uncle Yusuf");
  });
});
