import type { GraphState, MatchCandidate, PersonNode } from "./types";

/** Normalizes names for fuzzy comparison (lowercase, strip diacritics, collapse spaces). */
export function normalizeName(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Computes Jaro-Winkler similarity in [0, 1] between two strings.
 */
export function jaroWinkler(rawA: string, rawB: string): number {
  const a = normalizeName(rawA);
  const b = normalizeName(rawB);
  if (!a || !b) return 0;
  if (a === b) return 1;

  const maxDist = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const aMatches = new Array<boolean>(a.length).fill(false);
  const bMatches = new Array<boolean>(b.length).fill(false);

  let matches = 0;
  for (let i = 0; i < a.length; i++) {
    const start = Math.max(0, i - maxDist);
    const end = Math.min(i + maxDist + 1, b.length);
    for (let j = start; j < end; j++) {
      if (bMatches[j] || a[i] !== b[j]) continue;
      aMatches[i] = true;
      bMatches[j] = true;
      matches++;
      break;
    }
  }

  if (matches === 0) return 0;

  let transpositions = 0;
  let k = 0;
  for (let i = 0; i < a.length; i++) {
    if (!aMatches[i]) continue;
    while (!bMatches[k]) k++;
    if (a[i] !== b[k]) transpositions++;
    k++;
  }

  const jaro =
    (matches / a.length +
      matches / b.length +
      (matches - transpositions / 2) / matches) /
    3;

  let prefix = 0;
  const maxPrefix = Math.min(4, a.length, b.length);
  for (let i = 0; i < maxPrefix; i++) {
    if (a[i] === b[i]) prefix++;
    else break;
  }

  return jaro + prefix * 0.1 * (1 - jaro);
}

/**
 * Lightweight phonetic skeleton tuned for cross-cultural spelling variations
 * (e.g. Mohammed/Muhammad, Yusuf/Yousef, Tariq/Tarik, Sara/Sarah).
 */
export function phoneticKey(raw: string): string {
  const tokens = normalizeName(raw).split(" ").filter(Boolean);
  return tokens
    .map((token) => {
      const cleaned = token
        .replace(/ph/g, "f")
        .replace(/kh/g, "k")
        .replace(/gh/g, "g")
        .replace(/qu|q/g, "k")
        .replace(/z/g, "s")
        .replace(/c([eiy])/g, "s$1")
        .replace(/c/g, "k")
        .replace(/h$/g, "")
        .replace(/(.)\1+/g, "$1");
      if (cleaned.length <= 1) return cleaned;
      return cleaned[0] + cleaned.slice(1).replace(/[aeiouyh]/g, "");
    })
    .join(" ");
}

function phoneticSimilarity(a: string, b: string): number {
  const ka = phoneticKey(a);
  const kb = phoneticKey(b);
  if (!ka || !kb) return 0;
  if (ka === kb) return 1;
  return jaroWinkler(ka, kb) >= 0.9 ? 0.8 : 0;
}

function birthYearProximity(yearA: number | null, yearB: number | null): number {
  if (yearA === null || yearB === null) return 0.5;
  const diff = Math.abs(yearA - yearB);
  if (diff <= 2) return 1;
  if (diff <= 5) return 0.8;
  if (diff <= 10) return 0.45;
  if (diff <= 15) return 0.15;
  return 0;
}

function getNeighborNames(graph: GraphState, personId: string): Set<string> {
  const nameById = new Map(graph.persons.map((p) => [p.id, normalizeName(p.displayName)]));
  const neighbors = new Set<string>();

  for (const union of graph.unions) {
    const inUnion =
      union.partnerIds.includes(personId) || union.childIds.includes(personId);
    if (!inUnion) continue;
    for (const id of [...union.partnerIds, ...union.childIds]) {
      if (id === personId) continue;
      const n = nameById.get(id);
      if (n) neighbors.add(n);
    }
  }

  return neighbors;
}

function neighborJaccard(setA: Set<string>, setB: Set<string>): number {
  if (setA.size === 0 || setB.size === 0) return 0.35; // neutral prior when context is sparse
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection++;
  }
  const unionSize = setA.size + setB.size - intersection;
  return unionSize === 0 ? 0 : intersection / unionSize;
}

export interface MatchQuery {
  displayName: string;
  birthYear?: number | null;
  neighborNames?: string[];
  excludeIds?: string[];
}

/**
 * Scores existing persons in `graph` against a candidate anchor description.
 * Tiers: >= 0.88 auto_link, 0.65..0.87 needs_review, < 0.65 distinct.
 */
export function rankMatchCandidates(
  graph: GraphState,
  query: MatchQuery,
  limit = 5
): MatchCandidate[] {
  const excluded = new Set(query.excludeIds ?? []);
  const queryNeighbors = new Set(
    (query.neighborNames ?? []).map(normalizeName).filter(Boolean)
  );
  const queryBirth = query.birthYear ?? null;

  const candidates: MatchCandidate[] = [];

  for (const person of graph.persons) {
    if (excluded.has(person.id)) continue;

    const nameSim = jaroWinkler(query.displayName, person.displayName);
    const phoneSim = phoneticSimilarity(query.displayName, person.displayName);
    const yearSim = birthYearProximity(queryBirth, person.birthYear);
    const neighborSim = neighborJaccard(
      queryNeighbors,
      getNeighborNames(graph, person.id)
    );

    let score =
      0.45 * nameSim + 0.25 * phoneSim + 0.15 * yearSim + 0.15 * neighborSim;

    // Guardrail: large birth year gap (>18y) prevents accidental auto-linking across generations
    if (
      queryBirth !== null &&
      person.birthYear !== null &&
      Math.abs(queryBirth - person.birthYear) > 18
    ) {
      score = Math.min(score, 0.62);
    }

    const rounded = Math.round(score * 1000) / 1000;
    const tier: MatchCandidate["tier"] =
      rounded >= 0.88
        ? "auto_link"
        : rounded >= 0.65
          ? "needs_review"
          : "distinct";

    if (rounded >= 0.45) {
      candidates.push({
        personId: person.id,
        displayName: person.displayName,
        birthYear: person.birthYear,
        score: rounded,
        breakdown: {
          nameSimilarity: Math.round(nameSim * 1000) / 1000,
          phoneticMatch: Math.round(phoneSim * 1000) / 1000,
          birthYearProximity: Math.round(yearSim * 1000) / 1000,
          neighborOverlap: Math.round(neighborSim * 1000) / 1000,
        },
        tier,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, limit);
}

export interface AnchorMatchEvaluation {
  outcome: "auto_link" | "needs_review" | "none";
  ambiguous: boolean;
  topCandidate: MatchCandidate | null;
  reviewCandidates: MatchCandidate[];
}

/**
 * Evaluates anchor candidates with a same-name ambiguity guardrail:
 * if 2+ existing persons score >= 0.65 without a clear distinguishing gap
 * (age + neighbor overlap), never blindly auto-link — send all competing candidates to review.
 */
export function evaluateAnchorMatch(
  graph: GraphState,
  query: MatchQuery
): AnchorMatchEvaluation {
  const candidates = rankMatchCandidates(graph, query, 8);
  const viable = candidates.filter((c) => c.score >= 0.65);

  if (viable.length === 0) {
    return {
      outcome: "none",
      ambiguous: false,
      topCandidate: candidates[0] ?? null,
      reviewCandidates: [],
    };
  }

  const top = viable[0];
  const second = viable[1];
  const sameNormalizedCount = viable.filter(
    (c) => normalizeName(c.displayName) === normalizeName(top.displayName)
  ).length;

  const hasClearDisambiguation =
    !second ||
    (top.score - second.score >= 0.12 &&
      (top.breakdown.neighborOverlap > 0.35 ||
        (query.birthYear !== null &&
          query.birthYear !== undefined &&
          top.breakdown.birthYearProximity >= 0.8)));

  const ambiguous =
    viable.length >= 2 && (sameNormalizedCount >= 2 || !hasClearDisambiguation);

  if (ambiguous || top.tier === "needs_review") {
    return {
      outcome: "needs_review",
      ambiguous,
      topCandidate: top,
      reviewCandidates: viable.slice(0, 5),
    };
  }

  return {
    outcome: "auto_link",
    ambiguous: false,
    topCandidate: top,
    reviewCandidates: [top],
  };
}

/**
 * Convenience search helper for the interactive tree search bar & anchor dropdown.
 */
export function searchPersons(
  persons: PersonNode[],
  query: string,
  limit = 10
): PersonNode[] {
  const norm = normalizeName(query);
  if (!norm) return persons.slice(0, limit);

  return persons
    .map((person) => {
      const pNorm = normalizeName(person.displayName);
      const containsBoost = pNorm.includes(norm) ? 0.35 : 0;
      const sim = jaroWinkler(norm, pNorm) + containsBoost;
      return { person, sim };
    })
    .filter((item) => item.sim >= 0.55)
    .sort((a, b) => b.sim - a.sim)
    .slice(0, limit)
    .map((item) => item.person);
}
