import { describe, expect, it } from "vitest";
import { computeKinship } from "@/lib/graph/kinship";
import { translateKinship } from "@/lib/graph/kinship-i18n";
import type { GraphState } from "@/lib/graph/types";

function buildMultilingualFamily(): GraphState {
  return {
    treeId: "t1",
    title: "Deshmukh Family",
    rootPersonId: "pat_gp",
    persons: [
      { id: "pat_gp", treeId: "t1", displayName: "Ajoba", birthYear: 1940, gender: "male", bio: null, photoUrl: null, isLiving: false },
      { id: "pat_gm", treeId: "t1", displayName: "Aaji", birthYear: 1944, gender: "female", bio: null, photoUrl: null, isLiving: false },
      { id: "mat_gp", treeId: "t1", displayName: "Nana", birthYear: 1942, gender: "male", bio: null, photoUrl: null, isLiving: false },
      { id: "mat_gm", treeId: "t1", displayName: "Nani", birthYear: 1946, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "dad", treeId: "t1", displayName: "Dad", birthYear: 1970, gender: "male", bio: null, photoUrl: null, isLiving: true },
      { id: "tau", treeId: "t1", displayName: "Elder Uncle", birthYear: 1966, gender: "male", bio: null, photoUrl: null, isLiving: true },
      { id: "chacha", treeId: "t1", displayName: "Younger Uncle", birthYear: 1974, gender: "male", bio: null, photoUrl: null, isLiving: true },
      { id: "bua", treeId: "t1", displayName: "Atya", birthYear: 1972, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "mom", treeId: "t1", displayName: "Mom", birthYear: 1972, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "mama", treeId: "t1", displayName: "Mama", birthYear: 1970, gender: "male", bio: null, photoUrl: null, isLiving: true },
      { id: "maushi", treeId: "t1", displayName: "Maushi", birthYear: 1975, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "mausa", treeId: "t1", displayName: "Mausa", birthYear: 1973, gender: "male", bio: null, photoUrl: null, isLiving: true },
      { id: "me", treeId: "t1", displayName: "Me", birthYear: 1998, gender: "female", bio: null, photoUrl: null, isLiving: true },
      { id: "mavas_bhau", treeId: "t1", displayName: "Rohan", birthYear: 2000, gender: "male", bio: null, photoUrl: null, isLiving: true },
    ],
    unions: [
      { id: "u_pat", treeId: "t1", unionType: "marriage", startYear: 1964, partnerIds: ["pat_gp", "pat_gm"], childIds: ["tau", "dad", "bua", "chacha"] },
      { id: "u_mat", treeId: "t1", unionType: "marriage", startYear: 1968, partnerIds: ["mat_gp", "mat_gm"], childIds: ["mama", "mom", "maushi"] },
      { id: "u_parents", treeId: "t1", unionType: "marriage", startYear: 1995, partnerIds: ["dad", "mom"], childIds: ["me"] },
      { id: "u_maushi", treeId: "t1", unionType: "marriage", startYear: 1998, partnerIds: ["maushi", "mausa"], childIds: ["mavas_bhau"] },
    ],
  };
}

describe("kinship i18n (English / Hindi / Marathi)", () => {
  const graph = buildMultilingualFamily();

  it("maps graph paths once and translates accurately into EN, HI, and MR", () => {
    const mama = computeKinship(graph, "me", "mama")!;
    expect(translateKinship(mama, "en")).toBe("Maternal Uncle");
    expect(translateKinship(mama, "hi")).toContain("Mama");
    expect(translateKinship(mama, "mr")).toContain("Mama");

    const maushi = computeKinship(graph, "me", "maushi")!;
    expect(translateKinship(maushi, "en")).toBe("Maternal Aunt");
    expect(translateKinship(maushi, "hi")).toContain("Mausi");
    expect(translateKinship(maushi, "mr")).toContain("Maushi");

    const mausa = computeKinship(graph, "me", "mausa")!;
    expect(translateKinship(mausa, "hi")).toContain("Mausa");
    expect(translateKinship(mausa, "mr")).toContain("Mavsa");

    const tau = computeKinship(graph, "me", "tau")!;
    expect(translateKinship(tau, "hi")).toContain("Tauji");
    expect(translateKinship(tau, "mr")).toContain("Thorle Kaka");

    const chacha = computeKinship(graph, "me", "chacha")!;
    expect(translateKinship(chacha, "hi")).toContain("Chacha");
    expect(translateKinship(chacha, "mr")).toContain("Kaka");

    const bua = computeKinship(graph, "me", "bua")!;
    expect(translateKinship(bua, "hi")).toContain("Bua");
    expect(translateKinship(bua, "mr")).toContain("Atya");

    const cousin = computeKinship(graph, "me", "mavas_bhau")!;
    expect(translateKinship(cousin, "hi")).toContain("Mausera Bhai");
    expect(translateKinship(cousin, "mr")).toContain("Mavas Bhau");
  });
});
