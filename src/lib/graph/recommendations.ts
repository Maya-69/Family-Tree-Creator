import {
  describePrimaryRelation,
  isUnnamedNode,
  resolveDisplayTitle,
} from "./labels";
import { normalizeName, rankMatchCandidates } from "./matcher";
import type {
  AnchorRelationType,
  ComponentCluster,
  GraphState,
  PersonNode,
  SubmissionRecord,
} from "./types";

export interface WaitingClusterMemberDetail {
  person: PersonNode;
  title: string;
  relationSummary: string | null;
}

export interface WaitingPlacementRecommendation {
  id: string;
  action: "merge_person" | "link_relation";
  sourcePersonId: string;
  sourceLabel: string;
  targetPersonId: string;
  targetLabel: string;
  relation?: AnchorRelationType;
  confidence: number; // 0..100
  badge: string;
  reason: string;
}

export interface WaitingClusterSummary {
  cluster: ComponentCluster;
  members: WaitingClusterMemberDetail[];
  internalLinks: string[];
  submissions: SubmissionRecord[];
  recommendations: WaitingPlacementRecommendation[];
}

const KINSHIP_TITLE_PREFIXES = [
  "great-great-uncle",
  "great-great-aunt",
  "great-uncle",
  "great-aunt",
  "great-grandpa",
  "great-grandma",
  "great-grandfather",
  "great-grandmother",
  "grandpa",
  "grandma",
  "grandfather",
  "grandmother",
  "uncle",
  "aunt",
  "auntie",
  "chacha",
  "chachi",
  "tau",
  "tauji",
  "tai",
  "mama",
  "mami",
  "mausi",
  "mashi",
  "mausa",
  "bua",
  "atya",
  "kaka",
  "kaki",
  "dada",
  "dadi",
  "nana",
  "nani",
  "ajoba",
  "aaji",
];

function stripKinshipPrefix(name: string): string {
  const lower = name.trim().toLowerCase();
  for (const prefix of KINSHIP_TITLE_PREFIXES) {
    if (lower.startsWith(prefix + " ")) {
      const stripped = name.trim().slice(prefix.length).trim();
      if (stripped.length >= 2) return stripped;
    }
  }
  return name.trim();
}

function extractSurname(name: string): string | null {
  const parts = normalizeName(stripKinshipPrefix(name)).split(" ").filter(Boolean);
  if (parts.length < 2) return null;
  const last = parts[parts.length - 1];
  return last.length >= 3 ? last : null;
}

function formatRelationShort(relation: AnchorRelationType | null): string {
  switch (relation) {
    case "parent_of_anchor":
      return "Parent of";
    case "child_of_anchor":
      return "Child of";
    case "sibling_of_anchor":
      return "Sibling of";
    case "spouse_of_anchor":
      return "Spouse/Partner of";
    default:
      return "Related to";
  }
}

/**
 * Computes rich contextual details and ranked placement suggestions for a
 * waiting / unlinked cluster against the main connected tree.
 */
export function buildWaitingClusterSummary(
  graph: GraphState,
  cluster: ComponentCluster,
  mainCluster: ComponentCluster | undefined,
  submissions: SubmissionRecord[]
): WaitingClusterSummary {
  const personById = new Map(graph.persons.map((p) => [p.id, p]));
  const clusterSet = new Set(cluster.personIds);

  const members: WaitingClusterMemberDetail[] = cluster.personIds
    .map((id) => personById.get(id))
    .filter((p): p is PersonNode => Boolean(p))
    .map((person) => ({
      person,
      title: resolveDisplayTitle(graph, person),
      relationSummary: describePrimaryRelation(graph, person),
    }));

  // Summarize internal cluster unions into clear single-line descriptions
  const internalLinks: string[] = [];
  for (const u of graph.unions) {
    if (!cluster.unionIds.includes(u.id)) continue;
    const pNames = u.partnerIds
      .map((id) => personById.get(id))
      .filter((p): p is PersonNode => Boolean(p))
      .map((p) => resolveDisplayTitle(graph, p));
    const cNames = u.childIds
      .map((id) => personById.get(id))
      .filter((p): p is PersonNode => Boolean(p))
      .map((p) => resolveDisplayTitle(graph, p));

    if (pNames.length > 0 && cNames.length > 0) {
      internalLinks.push(`${pNames.join(" & ")} -> Parent of ${cNames.join(", ")}`);
    } else if (pNames.length >= 2) {
      internalLinks.push(`${pNames.join(" & ")} (Spouses / Partners)`);
    } else if (cNames.length >= 2) {
      internalLinks.push(`${cNames.join(", ")} (Siblings)`);
    }
  }

  const matchingSubs = submissions.filter(
    (s) =>
      s.status !== "rejected" &&
      s.clusterPersonIds.some((id) => clusterSet.has(id))
  );

  // Build recommendations against main component (or all outside-cluster persons if no main yet)
  const candidateTargetIds = new Set<string>(
    mainCluster && !cluster.isMain
      ? mainCluster.personIds
      : graph.persons.filter((p) => !clusterSet.has(p.id)).map((p) => p.id)
  );

  const recommendations: WaitingPlacementRecommendation[] = [];
  const seenKeys = new Set<string>();
  const excludeIds = graph.persons
    .filter((p) => !candidateTargetIds.has(p.id))
    .map((p) => p.id);

  // Local cluster neighbor names for each member (improves match scoring)
  const clusterNeighborNames = new Map<string, string[]>();
  for (const id of cluster.personIds) {
    const neigh = new Set<string>();
    for (const u of graph.unions) {
      if (u.partnerIds.includes(id) || u.childIds.includes(id)) {
        for (const other of [...u.partnerIds, ...u.childIds]) {
          if (other === id) continue;
          const op = personById.get(other);
          if (op && !isUnnamedNode(op)) {
            neigh.add(stripKinshipPrefix(op.displayName));
          }
        }
      }
    }
    clusterNeighborNames.set(id, Array.from(neigh));
  }

  const pushRec = (rec: WaitingPlacementRecommendation) => {
    const key = `${rec.action}:${rec.sourcePersonId}:${rec.targetPersonId}:${rec.relation ?? ""}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    recommendations.push(rec);
  };

  // 1. Name & phonetic matches (merge candidate) — check both exact name and prefix-stripped name
  for (const m of members) {
    if (isUnnamedNode(m.person)) continue;
    const rawName = m.person.displayName.trim();
    const strippedName = stripKinshipPrefix(rawName);
    const neighborNames = clusterNeighborNames.get(m.person.id) ?? [];

    const fullMatches = rankMatchCandidates(
      graph,
      {
        displayName: rawName,
        birthYear: m.person.birthYear,
        neighborNames,
        excludeIds,
      },
      3
    );

    const strippedMatches =
      strippedName !== rawName
        ? rankMatchCandidates(
            graph,
            {
              displayName: strippedName,
              birthYear: m.person.birthYear,
              neighborNames,
              excludeIds,
            },
            3
          )
        : [];

    const bestByTarget = new Map<string, number>();
    for (const match of [...fullMatches, ...strippedMatches]) {
      const prev = bestByTarget.get(match.personId) ?? 0;
      if (match.score > prev) bestByTarget.set(match.personId, match.score);
    }

    for (const [targetId, score] of bestByTarget.entries()) {
      if (score < 0.62) continue;
      const targetPerson = personById.get(targetId);
      if (!targetPerson) continue;
      const targetLabel = resolveDisplayTitle(graph, targetPerson);
      const pct = Math.min(99, Math.round(score * 100) + (m.person.isPlaceholder ? 5 : 0));
      pushRec({
        id: `merge_${m.person.id}_${targetId}`,
        action: "merge_person",
        sourcePersonId: m.person.id,
        sourceLabel: m.title,
        targetPersonId: targetId,
        targetLabel,
        confidence: pct,
        badge: `${Math.min(99, Math.round(score * 100))}% match`,
        reason: m.person.isPlaceholder
          ? `Bridge stub "${m.title}" closely matches "${targetLabel}" in the tree`
          : `"${m.title}" matches "${targetLabel}" (${Math.min(99, Math.round(score * 100))}% name/age similarity)`,
      });
    }
  }

  // 2. Submission hint + surname / birth-year generational placement clues
  const targetList = Array.from(candidateTargetIds)
    .map((id) => personById.get(id))
    .filter((p): p is PersonNode => Boolean(p))
    .filter((p) => !isUnnamedNode(p));

  for (const m of members) {
    if (m.person.isPlaceholder && !isUnnamedNode(m.person)) continue; // stubs are meant for merging
    const mSurname = isUnnamedNode(m.person)
      ? null
      : extractSurname(m.person.displayName);

    for (const target of targetList) {
      const tSurname = extractSurname(target.displayName);
      const sameSurname = Boolean(mSurname && tSurname && mSurname === tSurname);
      const tTitle = resolveDisplayTitle(graph, target);

      if (m.person.birthYear && target.birthYear) {
        const ageDiff = target.birthYear - m.person.birthYear; // >0 means waiting node is older

        if (ageDiff >= 18 && ageDiff <= 45) {
          const conf = sameSurname ? 76 : 58;
          pushRec({
            id: `rel_parent_${m.person.id}_${target.id}`,
            action: "link_relation",
            sourcePersonId: m.person.id,
            sourceLabel: m.title,
            targetPersonId: target.id,
            targetLabel: tTitle,
            relation: "parent_of_anchor",
            confidence: conf,
            badge: sameSurname ? "Surname + Age" : "Age clue",
            reason: `${m.title} (b. ${m.person.birthYear}) is ${ageDiff}y older than ${tTitle} (b. ${target.birthYear}) — possible parent`,
          });
        } else if (ageDiff <= -18 && ageDiff >= -45) {
          const conf = sameSurname ? 76 : 58;
          pushRec({
            id: `rel_child_${m.person.id}_${target.id}`,
            action: "link_relation",
            sourcePersonId: m.person.id,
            sourceLabel: m.title,
            targetPersonId: target.id,
            targetLabel: tTitle,
            relation: "child_of_anchor",
            confidence: conf,
            badge: sameSurname ? "Surname + Age" : "Age clue",
            reason: `${m.title} (b. ${m.person.birthYear}) is ${Math.abs(ageDiff)}y younger than ${tTitle} (b. ${target.birthYear}) — possible child`,
          });
        } else if (sameSurname && Math.abs(ageDiff) <= 12) {
          pushRec({
            id: `rel_sib_${m.person.id}_${target.id}`,
            action: "link_relation",
            sourcePersonId: m.person.id,
            sourceLabel: m.title,
            targetPersonId: target.id,
            targetLabel: tTitle,
            relation: "sibling_of_anchor",
            confidence: 68,
            badge: "Surname + Age",
            reason: `${m.title} shares the "${mSurname}" family name and generation with ${tTitle} — possible sibling`,
          });
        }
      } else if (sameSurname) {
        pushRec({
          id: `rel_surname_${m.person.id}_${target.id}`,
          action: "link_relation",
          sourcePersonId: m.person.id,
          sourceLabel: m.title,
          targetPersonId: target.id,
          targetLabel: tTitle,
          relation: "child_of_anchor",
          confidence: 60,
          badge: "Shared surname",
          reason: `Shares the "${mSurname}" family name with ${tTitle}`,
        });
      }
    }
  }

  // Boost score if a SubmissionRecord explicitly named an anchor relation or candidate
  for (const sub of matchingSubs) {
    if (sub.anchorText && !sub.candidatePersonIds?.length) {
      const strippedAnchor = stripKinshipPrefix(sub.anchorText);
      const anchorHits = rankMatchCandidates(
        graph,
        { displayName: strippedAnchor, excludeIds },
        2
      );
      for (const hit of anchorHits) {
        if (hit.score < 0.62) continue;
        // Skip redundant link_relation if a bridge-stub merge already targets this person
        if (
          recommendations.some(
            (r) => r.action === "merge_person" && r.targetPersonId === hit.personId
          )
        ) {
          continue;
        }
        const t = personById.get(hit.personId);
        const subject =
          members.find((m) => !m.person.isPlaceholder) ?? members[0];
        if (!t || !subject) continue;
        const pct = Math.min(95, Math.round(hit.score * 100));
        pushRec({
          id: `sub_hint_${subject.person.id}_${t.id}`,
          action: "link_relation",
          sourcePersonId: subject.person.id,
          sourceLabel: subject.title,
          targetPersonId: t.id,
          targetLabel: resolveDisplayTitle(graph, t),
          relation: sub.anchorRelation ?? "child_of_anchor",
          confidence: pct,
          badge: "Submission hint",
          reason: `Submitter entered "${sub.anchorText}" (${formatRelationShort(sub.anchorRelation)}) — similar to ${resolveDisplayTitle(graph, t)}`,
        });
      }
    }
  }

  recommendations.sort((a, b) => b.confidence - a.confidence);

  return {
    cluster,
    members,
    internalLinks,
    submissions: matchingSubs,
    recommendations: recommendations.slice(0, 3),
  };
}

export { formatRelationShort };
