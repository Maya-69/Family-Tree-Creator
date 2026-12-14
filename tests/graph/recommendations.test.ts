import { describe, expect, it } from "vitest";
import { computeComponents } from "@/lib/graph/components";
import { buildWaitingClusterSummary } from "@/lib/graph/recommendations";
import type { GraphState, SubmissionRecord } from "@/lib/graph/types";

describe("waiting cluster recommendations", () => {
  it("extracts internal links, submission provenance, and suggests prefix-stripped & surname/age placements", () => {
    const graph: GraphState = {
      treeId: "t1",
      title: "Khan & Sharma Family",
      rootPersonId: "p_maya",
      persons: [
        { id: "p_maya", treeId: "t1", displayName: "Maya Khan", birthYear: 1995, gender: "female", bio: "Chicago", photoUrl: null, isLiving: true },
        { id: "p_yusuf", treeId: "t1", displayName: "Yusuf Khan", birthYear: 1945, gender: "male", bio: null, photoUrl: null, isLiving: false },
        // Detached cluster 1: Sara -> Child of "Great-Uncle Yusuf Khan" bridge stub
        { id: "p_sara", treeId: "t1", displayName: "Sara", birthYear: 2002, gender: "female", bio: "Pune", photoUrl: null, isLiving: true },
        { id: "p_yusuf_stub", treeId: "t1", displayName: "Great-Uncle Yusuf Khan", birthYear: null, gender: "unspecified", bio: null, photoUrl: null, isLiving: true, isPlaceholder: true },
        // Detached cluster 2: unlinked grandfather sharing surname & age gap with Maya Khan
        { id: "p_gp_unlinked", treeId: "t1", displayName: "Ibrahim Khan", birthYear: 1966, gender: "male", bio: "Dad", photoUrl: null, isLiving: true },
      ],
      unions: [
        { id: "u_main", treeId: "t1", unionType: "marriage", startYear: 1994, partnerIds: ["p_yusuf"], childIds: ["p_maya"] },
        { id: "u_wait", treeId: "t1", unionType: "unknown", startYear: null, partnerIds: ["p_yusuf_stub"], childIds: ["p_sara"] },
      ],
    };

    const clusters = computeComponents(graph);
    const main = clusters.find((c) => c.isMain)!;
    const saraCluster = clusters.find((c) => c.personIds.includes("p_sara"))!;
    const ibrahimCluster = clusters.find((c) => c.personIds.includes("p_gp_unlinked"))!;

    const subs: SubmissionRecord[] = [
      {
        id: "sub_1",
        treeId: "t1",
        status: "waiting_bridge",
        submittedByName: "Sara",
        anchorText: "Great-Uncle Yusuf Khan",
        anchorRelation: "child_of_anchor",
        candidatePersonId: null,
        matchScore: null,
        clusterPersonIds: ["p_sara", "p_yusuf_stub"],
        createdAt: "2026-12-13T10:00:00.000Z",
      },
    ];

    const saraSummary = buildWaitingClusterSummary(graph, saraCluster, main, subs);
    expect(saraSummary.internalLinks[0]).toContain("Great-Uncle Yusuf Khan -> Parent of Sara");
    expect(saraSummary.submissions).toHaveLength(1);
    expect(saraSummary.recommendations.length).toBeGreaterThanOrEqual(1);
    expect(saraSummary.recommendations[0].action).toBe("merge_person");
    expect(saraSummary.recommendations[0].targetPersonId).toBe("p_yusuf");

    const ibrahimSummary = buildWaitingClusterSummary(graph, ibrahimCluster, main, subs);
    expect(ibrahimSummary.recommendations.length).toBeGreaterThanOrEqual(1);
    expect(
      ibrahimSummary.recommendations.some(
        (r) =>
          r.action === "link_relation" &&
          r.targetPersonId === "p_maya" &&
          r.relation === "parent_of_anchor"
      )
    ).toBe(true);
  });
});
