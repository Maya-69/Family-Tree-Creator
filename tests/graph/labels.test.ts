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
    expect(ctx1.relationText).toBe("Rajesh & Sunita's Son");
    expect(ctx1.birthText).toBe("b. 1998");
    expect(ctx1.fullContext).toContain("Rajesh & Sunita's Son");

    const ctx2 = describePersonContext(graph, rohitMat, "p_me");
    expect(ctx2.relationText).toBe("Neha's Husband");
    expect(formatPersonOptionLabel(graph, rohitMat, "p_me")).toContain("Neha's Husband");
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

    expect(resolveDisplayTitle(blankGraph, blankSon, "en")).toBe("Meena's Son");
    expect(resolveDisplayTitle(blankGraph, blankSon, "hi")).toBe("Meena का बेटा");
    expect(resolveDisplayTitle(blankGraph, blankSon, "mr")).toBe("Meena चा मुलगा");

    expect(resolveDisplayTitle(blankGraph, blankBro, "en")).toBe("Rohit's Brother");
    expect(resolveDisplayTitle(blankGraph, namedBridge, "en")).toBe("Great-Uncle Yusuf");
  });

  it("handles nested blank chains, parentless sibling hops, and duplicate anchor disambiguation", () => {
    const chainGraph: GraphState = {
      treeId: "t3",
      title: "Robust Naming Test",
      rootPersonId: "p_grandpa",
      persons: [
        { id: "p_grandpa", treeId: "t3", displayName: "Grandpa", birthYear: 1940, gender: "male", bio: null, photoUrl: null, isLiving: false },
        { id: "p_blank_dad", treeId: "t3", displayName: "", birthYear: null, gender: "male", bio: null, photoUrl: null, isLiving: true, isPlaceholder: true },
        { id: "p_blank_grandkid", treeId: "t3", displayName: "", birthYear: null, gender: "female", bio: null, photoUrl: null, isLiving: true, isPlaceholder: true },
        { id: "p_blank_dil", treeId: "t3", displayName: "", birthYear: null, gender: "female", bio: null, photoUrl: null, isLiving: true, isPlaceholder: true },
        { id: "p_rohit", treeId: "t3", displayName: "Rohit", birthYear: 1990, gender: "male", bio: null, photoUrl: null, isLiving: true },
        { id: "p_blank_sib", treeId: "t3", displayName: "", birthYear: null, gender: "male", bio: null, photoUrl: null, isLiving: true, isPlaceholder: true },
        { id: "p_blank_nephew", treeId: "t3", displayName: "", birthYear: null, gender: "male", bio: null, photoUrl: null, isLiving: true, isPlaceholder: true },
        { id: "p_dup_a", treeId: "t3", displayName: "Sam", birthYear: 1975, gender: "male", bio: null, photoUrl: null, isLiving: true },
        { id: "p_dup_b", treeId: "t3", displayName: "Sam", birthYear: 2002, gender: "male", bio: null, photoUrl: null, isLiving: true },
        { id: "p_dup_child", treeId: "t3", displayName: "", birthYear: null, gender: "male", bio: null, photoUrl: null, isLiving: true, isPlaceholder: true },
        { id: "p_iso_1", treeId: "t3", displayName: "", birthYear: null, gender: "unspecified", bio: null, photoUrl: null, isLiving: true, isPlaceholder: true },
        { id: "p_iso_2", treeId: "t3", displayName: "", birthYear: null, gender: "unspecified", bio: null, photoUrl: null, isLiving: true, isPlaceholder: true },
      ],
      unions: [
        { id: "u_gp", treeId: "t3", unionType: "unknown", startYear: null, partnerIds: ["p_grandpa"], childIds: ["p_blank_dad"] },
        { id: "u_bd", treeId: "t3", unionType: "marriage", startYear: null, partnerIds: ["p_blank_dad", "p_blank_dil"], childIds: ["p_blank_grandkid"] },
        { id: "u_sib", treeId: "t3", unionType: "unknown", startYear: null, partnerIds: [], childIds: ["p_rohit", "p_blank_sib"] },
        { id: "u_bs", treeId: "t3", unionType: "unknown", startYear: null, partnerIds: ["p_blank_sib"], childIds: ["p_blank_nephew"] },
        { id: "u_sam", treeId: "t3", unionType: "unknown", startYear: null, partnerIds: ["p_dup_a"], childIds: ["p_dup_child"] },
        { id: "u_iso", treeId: "t3", unionType: "unknown", startYear: null, partnerIds: ["p_iso_1"], childIds: ["p_iso_2"] },
      ],
    };

    const blankGrandkid = chainGraph.persons.find((p) => p.id === "p_blank_grandkid")!;
    const blankDil = chainGraph.persons.find((p) => p.id === "p_blank_dil")!;
    const blankNephew = chainGraph.persons.find((p) => p.id === "p_blank_nephew")!;
    const dupChild = chainGraph.persons.find((p) => p.id === "p_dup_child")!;
    const isoChild = chainGraph.persons.find((p) => p.id === "p_iso_2")!;

    expect(resolveDisplayTitle(chainGraph, blankGrandkid, "en")).toBe("Grandpa's Granddaughter");
    expect(resolveDisplayTitle(chainGraph, blankGrandkid, "hi")).toBe("Grandpa की पोती");
    expect(resolveDisplayTitle(chainGraph, blankGrandkid, "mr")).toBe("Grandpa ची नात");
    expect(resolveDisplayTitle(chainGraph, blankDil, "en")).toBe("Grandpa's Daughter-in-law");
    expect(resolveDisplayTitle(chainGraph, blankNephew, "en")).toBe("Rohit's Nephew");
    expect(resolveDisplayTitle(chainGraph, dupChild, "en")).toBe("Sam (b. 1975)'s Son");
    expect(resolveDisplayTitle(chainGraph, isoChild, "en")).toBe("Unnamed Relative");
  });
});
