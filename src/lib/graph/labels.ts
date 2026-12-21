import { computeKinship, computeLineageBuckets } from "./kinship";
import type { KinshipLanguage } from "./kinship-i18n";
import { normalizeName } from "./matcher";
import type { GenderOption, GraphState, KinshipResult, PersonNode } from "./types";

const LEGACY_PLACEHOLDER_NAMES = new Set([
  "unknown",
  "unknown relative",
  "unknown parent",
  "unknown child",
  "unknown sibling",
  "unknown spouse",
  "unnamed",
  "unnamed relative",
]);

/** Returns true if a person node has no real entered name (blank or legacy placeholder). */
export function isUnnamedNode(person: PersonNode): boolean {
  const trimmed = person.displayName.trim();
  if (!trimmed) return true;
  return (
    Boolean(person.isPlaceholder) &&
    LEGACY_PLACEHOLDER_NAMES.has(trimmed.toLowerCase())
  );
}

export interface PersonContextInfo {
  /** Concise relational identifier, e.g. "Son of Rajesh & Sunita" or "Husband of Meena" */
  relationText: string | null;
  /** Side relative to anchor person, e.g. "Dad's side" | "Mom's side" */
  lineageSideLabel: string | null;
  /** Formatted birth year tag, e.g. "b. 1998" */
  birthText: string | null;
  /** Combined human-readable context subtitle */
  fullContext: string;
}

/** Returns normalized display names that appear on 2+ persons in the graph. */
export function getDuplicateNameSet(persons: PersonNode[]): Set<string> {
  const counts = new Map<string, number>();
  for (const p of persons) {
    if (isUnnamedNode(p)) continue;
    const norm = normalizeName(p.displayName);
    if (!norm) continue;
    counts.set(norm, (counts.get(norm) ?? 0) + 1);
  }
  const duplicates = new Set<string>();
  for (const [name, count] of counts.entries()) {
    if (count >= 2) duplicates.add(name);
  }
  return duplicates;
}

export function hasDuplicateName(graph: GraphState, person: PersonNode): boolean {
  if (isUnnamedNode(person)) return false;
  const norm = normalizeName(person.displayName);
  if (!norm) return false;
  let count = 0;
  for (const p of graph.persons) {
    if (!isUnnamedNode(p) && normalizeName(p.displayName) === norm) {
      count++;
      if (count >= 2) return true;
    }
  }
  return false;
}

function getImmediateRelatives(
  graph: GraphState,
  personId: string,
  personById: Map<string, PersonNode>
) {
  const parents: PersonNode[] = [];
  const spouses: PersonNode[] = [];
  const children: PersonNode[] = [];
  const siblings: PersonNode[] = [];

  for (const u of graph.unions) {
    if (u.childIds.includes(personId)) {
      for (const pid of u.partnerIds) {
        const p = personById.get(pid);
        if (p && !parents.some((x) => x.id === p.id)) parents.push(p);
      }
      for (const sid of u.childIds) {
        if (sid === personId) continue;
        const s = personById.get(sid);
        if (s && !siblings.some((x) => x.id === s.id)) siblings.push(s);
      }
    }
    if (u.partnerIds.includes(personId)) {
      for (const pid of u.partnerIds) {
        if (pid === personId) continue;
        const p = personById.get(pid);
        if (p && !spouses.some((x) => x.id === p.id)) spouses.push(p);
      }
      for (const cid of u.childIds) {
        const c = personById.get(cid);
        if (c && !children.some((x) => x.id === c.id)) children.push(c);
      }
    }
  }

  return { parents, spouses, children, siblings };
}

function formatPossessiveEn(label: string): string {
  const trimmed = label.trim();
  if (!trimmed) return "Relative's";
  if (/['’]s$/i.test(trimmed)) return trimmed;
  return `${trimmed}'s`;
}

function formatAnchorLabel(
  anchor: PersonNode,
  duplicateNames: Set<string>
): string {
  const name = anchor.displayName.trim();
  if (duplicateNames.has(normalizeName(name)) && anchor.birthYear) {
    return `${name} (b. ${anchor.birthYear})`;
  }
  return name;
}

function formatNamedPair(
  list: PersonNode[],
  duplicateNames: Set<string>
): string {
  const named = list.filter((p) => !isUnnamedNode(p));
  if (named.length === 0) return "";
  const names = named.map((p) => formatAnchorLabel(p, duplicateNames));
  if (names.length === 1) return names[0];
  return `${names[0]} & ${names[1]}`;
}

type BlankRelKind = "child" | "spouse" | "parent" | "sibling";

function formatBlankRelationLabel(
  kind: BlankRelKind,
  gender: GenderOption,
  anchorLabel: string,
  extraCount: number,
  lang: KinshipLanguage
): string {
  const suffix = extraCount > 0 ? ` (+${extraCount})` : "";

  if (lang === "hi") {
    const noun =
      kind === "child"
        ? gender === "male"
          ? "बेटा"
          : gender === "female"
            ? "बेटी"
            : "संतान"
        : kind === "sibling"
          ? gender === "male"
            ? "भाई"
            : gender === "female"
              ? "बहन"
              : "भाई-बहन"
          : kind === "spouse"
            ? gender === "male"
              ? "पति"
              : gender === "female"
                ? "पत्नी"
                : "जीवनसाथी"
            : gender === "male"
              ? "पिता"
              : gender === "female"
                ? "माँ"
                : "माता-पिता";
    const prep =
      gender === "female"
        ? "की"
        : kind === "parent" && gender === "male"
          ? "के"
          : kind === "child" && gender === "unspecified"
            ? "की"
            : kind === "sibling" && gender === "unspecified"
              ? "के"
              : kind === "spouse" && gender === "unspecified"
                ? "के"
                : kind === "parent" && gender === "unspecified"
                  ? "के"
                  : "का";
    return `${anchorLabel} ${prep} ${noun}${suffix}`;
  }

  if (lang === "mr") {
    const noun =
      kind === "child"
        ? gender === "male"
          ? "मुलगा"
          : gender === "female"
            ? "मुलगी"
            : "अपत्य"
        : kind === "sibling"
          ? gender === "male"
            ? "भाऊ"
            : gender === "female"
              ? "बहीण"
              : "भावंड"
          : kind === "spouse"
            ? gender === "male"
              ? "पती"
              : gender === "female"
                ? "पत्नी"
                : "जोडीदार"
            : gender === "male"
              ? "वडील"
              : gender === "female"
                ? "आई"
                : "पालक";
    const prep =
      gender === "female"
        ? "ची"
        : kind === "parent" && gender === "male"
          ? "चे"
          : kind === "child" && gender === "unspecified"
            ? "चे"
            : kind === "sibling" && gender === "unspecified"
              ? "चे"
              : kind === "parent" && gender === "unspecified"
                ? "चे"
                : "चा";
    return `${anchorLabel} ${prep} ${noun}${suffix}`;
  }

  const enRole =
    kind === "child"
      ? gender === "male"
        ? "Son"
        : gender === "female"
          ? "Daughter"
          : "Child"
      : kind === "sibling"
        ? gender === "male"
          ? "Brother"
          : gender === "female"
            ? "Sister"
            : "Sibling"
        : kind === "spouse"
          ? gender === "male"
            ? "Husband"
            : gender === "female"
              ? "Wife"
              : "Spouse"
          : gender === "male"
            ? "Father"
            : gender === "female"
              ? "Mother"
              : "Parent";
  return `${formatPossessiveEn(anchorLabel)} ${enRole}${suffix}`;
}

interface BfsHopCandidate {
  anchor: PersonNode;
  depth: number;
  /** Steps expressed in direction `anchor -> person` */
  stepsFromAnchor: Array<"parent" | "child" | "spouse" | "sibling">;
  allAncestors: boolean;
}

const REVERSE_HOP: Record<
  "parent" | "child" | "spouse" | "sibling",
  "parent" | "child" | "spouse" | "sibling"
> = {
  parent: "child",
  child: "parent",
  spouse: "spouse",
  sibling: "sibling",
};

function findNearestNamedAnchors(
  graph: GraphState,
  personId: string,
  personById: Map<string, PersonNode>,
  maxDepth = 4
): BfsHopCandidate[] {
  const visited = new Set<string>([personId]);
  const queue: Array<{
    id: string;
    depth: number;
    stepsFromPerson: Array<"parent" | "child" | "spouse" | "sibling">;
  }> = [{ id: personId, depth: 0, stepsFromPerson: [] }];

  const matches: BfsHopCandidate[] = [];
  let minFoundDepth = Infinity;

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr.depth >= minFoundDepth || curr.depth >= maxDepth) continue;

    const rels = getImmediateRelatives(graph, curr.id, personById);
    const neighbors: Array<{
      node: PersonNode;
      hop: "parent" | "child" | "spouse" | "sibling";
    }> = [
      ...rels.parents.map((node) => ({ node, hop: "parent" as const })),
      ...rels.children.map((node) => ({ node, hop: "child" as const })),
      ...rels.spouses.map((node) => ({ node, hop: "spouse" as const })),
      ...rels.siblings.map((node) => ({ node, hop: "sibling" as const })),
    ];

    for (const { node, hop } of neighbors) {
      if (visited.has(node.id)) continue;
      visited.add(node.id);
      const nextDepth = curr.depth + 1;
      const nextStepsFromPerson = [...curr.stepsFromPerson, hop];

      if (!isUnnamedNode(node)) {
        minFoundDepth = Math.min(minFoundDepth, nextDepth);
        const stepsFromAnchor = nextStepsFromPerson
          .slice()
          .reverse()
          .map((s) => REVERSE_HOP[s]);
        matches.push({
          anchor: node,
          depth: nextDepth,
          stepsFromAnchor,
          allAncestors: nextStepsFromPerson.every((s) => s === "parent"),
        });
      } else if (nextDepth < minFoundDepth && nextDepth < maxDepth) {
        queue.push({
          id: node.id,
          depth: nextDepth,
          stepsFromPerson: nextStepsFromPerson,
        });
      }
    }
  }

  matches.sort((a, b) => {
    if (a.depth !== b.depth) return a.depth - b.depth;
    const aRoot = a.anchor.id === graph.rootPersonId ? 0 : 1;
    const bRoot = b.anchor.id === graph.rootPersonId ? 0 : 1;
    if (aRoot !== bRoot) return aRoot - bRoot;
    if (a.allAncestors !== b.allAncestors) return a.allAncestors ? -1 : 1;
    return 0;
  });

  return matches;
}

interface LocalizedNoun {
  en: string;
  hi: string;
  mr: string;
  hiPrep?: "का" | "की" | "के";
  mrPrep?: "चा" | "ची" | "चे";
}

function formatLocalizedAnchorNoun(
  anchorLabel: string,
  noun: LocalizedNoun,
  lang: KinshipLanguage
): string {
  if (lang === "hi") {
    return `${anchorLabel} ${noun.hiPrep ?? "का"} ${noun.hi}`;
  }
  if (lang === "mr") {
    return `${anchorLabel} ${noun.mrPrep ?? "चा"} ${noun.mr}`;
  }
  return `${formatPossessiveEn(anchorLabel)} ${noun.en}`;
}

function compactNounFromKinship(
  kinship: KinshipResult,
  gender: GenderOption
): LocalizedNoun {
  const k = kinship.canonicalKey;
  if (k === "grandson") {
    return { en: "Grandson", hi: "पोता", mr: "नातू", hiPrep: "का", mrPrep: "चा" };
  }
  if (k === "granddaughter") {
    return { en: "Granddaughter", hi: "पोती", mr: "नात", hiPrep: "की", mrPrep: "ची" };
  }
  if (k === "grandchild") {
    return {
      en: "Grandchild",
      hi: "पोता / पोती",
      mr: "नातू / नात",
      hiPrep: "के",
      mrPrep: "चे",
    };
  }
  if (k === "paternal_grandfather" || k === "maternal_grandfather" || k === "grandfather") {
    return { en: "Grandfather", hi: "दादा / नाना", mr: "आजोबा", hiPrep: "के", mrPrep: "चे" };
  }
  if (k === "paternal_grandmother" || k === "maternal_grandmother" || k === "grandmother") {
    return { en: "Grandmother", hi: "दादी / नानी", mr: "आजी", hiPrep: "की", mrPrep: "ची" };
  }
  if (k === "paternal_grandparent" || k === "maternal_grandparent" || k === "grandparent") {
    return {
      en: "Grandparent",
      hi: "दादा-दादी",
      mr: "आजोबा-आजी",
      hiPrep: "के",
      mrPrep: "चे",
    };
  }
  if (k?.startsWith("cousin")) {
    return {
      en: "Cousin",
      hi: "चचेरा/ममेरा भाई-बहन",
      mr: "चुलत/मामे भावंड",
      hiPrep: "का",
      mrPrep: "चे",
    };
  }
  if (k?.startsWith("nephew")) {
    return { en: "Nephew", hi: "भतीजा / भांजा", mr: "पुतण्या / भाचा", hiPrep: "का", mrPrep: "चा" };
  }
  if (k?.startsWith("niece_nephew")) {
    if (gender === "male") {
      return { en: "Nephew", hi: "भतीजा / भांजा", mr: "पुतण्या / भाचा", hiPrep: "का", mrPrep: "चा" };
    }
    if (gender === "female") {
      return { en: "Niece", hi: "भतीजी / भांजी", mr: "पुतणी / भाची", hiPrep: "की", mrPrep: "ची" };
    }
    return { en: "Nephew / Niece", hi: "भतीजा/भतीजी", mr: "पुतण्या/पुतणी", hiPrep: "का", mrPrep: "चा" };
  }
  if (k?.startsWith("niece")) {
    return { en: "Niece", hi: "भतीजी / भांजी", mr: "पुतणी / भाची", hiPrep: "की", mrPrep: "ची" };
  }
  if (
    k === "paternal_uncle_elder" ||
    k === "paternal_uncle_younger" ||
    k === "paternal_uncle" ||
    k === "maternal_uncle" ||
    k === "paternal_aunt_husband" ||
    k === "maternal_aunt_husband"
  ) {
    return { en: "Uncle", hi: "चाचा / मामा", mr: "काका / मामा", hiPrep: "के", mrPrep: "चे" };
  }
  if (
    k === "paternal_aunt_spouse" ||
    k === "paternal_aunt_blood" ||
    k === "maternal_uncle_spouse" ||
    k === "maternal_aunt_blood"
  ) {
    return { en: "Aunt", hi: "बुआ / मौसी", mr: "आत्या / मावशी", hiPrep: "की", mrPrep: "ची" };
  }
  if (k === "aunt_uncle" || k === "aunt_uncle_marriage") {
    if (gender === "male") {
      return { en: "Uncle", hi: "चाचा / मामा", mr: "काका / मामा", hiPrep: "के", mrPrep: "चे" };
    }
    if (gender === "female") {
      return { en: "Aunt", hi: "बुआ / मौसी", mr: "आत्या / मावशी", hiPrep: "की", mrPrep: "ची" };
    }
    return { en: "Aunt / Uncle", hi: "चाचा-मामा", mr: "काका-मामा", hiPrep: "के", mrPrep: "चे" };
  }
  if (k === "father_in_law") {
    return { en: "Father-in-law", hi: "ससुर", mr: "सासरे", hiPrep: "के", mrPrep: "चे" };
  }
  if (k === "mother_in_law") {
    return { en: "Mother-in-law", hi: "सास", mr: "सासू", hiPrep: "की", mrPrep: "ची" };
  }
  if (k === "parent_in_law") {
    return { en: "Parent-in-law", hi: "सास-ससुर", mr: "सासू-सासरे", hiPrep: "के", mrPrep: "चे" };
  }
  if (k === "son_in_law") {
    return { en: "Son-in-law", hi: "दामाद", mr: "जावई", hiPrep: "के", mrPrep: "चे" };
  }
  if (k === "daughter_in_law") {
    return { en: "Daughter-in-law", hi: "बहू", mr: "सून", hiPrep: "की", mrPrep: "ची" };
  }
  if (k === "child_in_law") {
    return {
      en: gender === "male" ? "Son-in-law" : gender === "female" ? "Daughter-in-law" : "Child-in-law",
      hi: gender === "female" ? "बहू" : "दामाद / बहू",
      mr: gender === "female" ? "सून" : "जावई / सून",
      hiPrep: gender === "female" ? "की" : "के",
      mrPrep: gender === "female" ? "ची" : "चे",
    };
  }
  if (k === "brother_in_law") {
    return { en: "Brother-in-law", hi: "जीजा / देवर", mr: "मेहुणा / दीर", hiPrep: "के", mrPrep: "चे" };
  }
  if (k === "sister_in_law") {
    return { en: "Sister-in-law", hi: "भाभी / साली", mr: "वहिनी / मेहुणी", hiPrep: "की", mrPrep: "ची" };
  }
  if (k === "sibling_in_law") {
    return { en: "Sibling-in-law", hi: "भाभी / जीजा", mr: "वहिनी / मेहुणा", hiPrep: "के", mrPrep: "चे" };
  }
  if (kinship.upSteps >= 3 && kinship.downSteps === 0) {
    return {
      en: gender === "male" ? "Great-Grandfather" : gender === "female" ? "Great-Grandmother" : "Great-Grandparent",
      hi: gender === "female" ? "परदादी / परनानी" : "परदादा / परनाना",
      mr: gender === "female" ? "पणजी" : "पणजोबा",
      hiPrep: gender === "female" ? "की" : "के",
      mrPrep: gender === "female" ? "ची" : "चे",
    };
  }
  if (kinship.upSteps === 0 && kinship.downSteps >= 3) {
    return {
      en: gender === "male" ? "Great-Grandson" : gender === "female" ? "Great-Granddaughter" : "Great-Grandchild",
      hi: gender === "female" ? "परपोती" : "परपोता / परपोती",
      mr: gender === "female" ? "पणती" : "पणतू",
      hiPrep: gender === "female" ? "की" : "का",
      mrPrep: gender === "female" ? "ची" : "चा",
    };
  }
  return { en: "Relative", hi: "रिश्तेदार", mr: "नातेवाईक", hiPrep: "के", mrPrep: "चे" };
}

function compactNounFromTwoHops(
  stepsFromAnchor: Array<"parent" | "child" | "spouse" | "sibling">,
  gender: GenderOption
): LocalizedNoun {
  if (stepsFromAnchor.length === 2) {
    const [a, b] = stepsFromAnchor;
    if (a === "sibling" && b === "child") {
      if (gender === "male") {
        return { en: "Nephew", hi: "भतीजा / भांजा", mr: "पुतण्या / भाचा", hiPrep: "का", mrPrep: "चा" };
      }
      if (gender === "female") {
        return { en: "Niece", hi: "भतीजी / भांजी", mr: "पुतणी / भाची", hiPrep: "की", mrPrep: "ची" };
      }
      return { en: "Sibling's Child", hi: "भाई-बहन की संतान", mr: "भावंडाचे अपत्य", hiPrep: "के", mrPrep: "चे" };
    }
    if (a === "parent" && b === "sibling") {
      if (gender === "male") {
        return { en: "Uncle", hi: "चाचा / मामा", mr: "काका / मामा", hiPrep: "के", mrPrep: "चे" };
      }
      if (gender === "female") {
        return { en: "Aunt", hi: "बुआ / मौसी", mr: "आत्या / मावशी", hiPrep: "की", mrPrep: "ची" };
      }
      return { en: "Aunt / Uncle", hi: "चाचा / बुआ", mr: "काका / आत्या", hiPrep: "के", mrPrep: "चे" };
    }
    if (a === "child" && b === "child") {
      if (gender === "male") return { en: "Grandson", hi: "पोता", mr: "नातू", hiPrep: "का", mrPrep: "चा" };
      if (gender === "female") return { en: "Granddaughter", hi: "पोती", mr: "नात", hiPrep: "की", mrPrep: "ची" };
      return { en: "Grandchild", hi: "पोता / पोती", mr: "नातू / नात", hiPrep: "के", mrPrep: "चे" };
    }
    if (a === "parent" && b === "parent") {
      if (gender === "male") return { en: "Grandfather", hi: "दादा / नाना", mr: "आजोबा", hiPrep: "के", mrPrep: "चे" };
      if (gender === "female") return { en: "Grandmother", hi: "दादी / नानी", mr: "आजी", hiPrep: "की", mrPrep: "ची" };
      return { en: "Grandparent", hi: "दादा-दादी", mr: "आजोबा-आजी", hiPrep: "के", mrPrep: "चे" };
    }
    if ((a === "sibling" && b === "spouse") || (a === "spouse" && b === "sibling")) {
      if (gender === "male") return { en: "Brother-in-law", hi: "जीजा / देवर", mr: "मेहुणा / दीर", hiPrep: "के", mrPrep: "चे" };
      if (gender === "female") return { en: "Sister-in-law", hi: "भाभी / साली", mr: "वहिनी / मेहुणी", hiPrep: "की", mrPrep: "ची" };
      return { en: "Sibling-in-law", hi: "भाभी / जीजा", mr: "वहिनी / मेहुणा", hiPrep: "के", mrPrep: "चे" };
    }
    if (a === "child" && b === "spouse") {
      if (gender === "male") return { en: "Son-in-law", hi: "दामाद", mr: "जावई", hiPrep: "के", mrPrep: "चे" };
      if (gender === "female") return { en: "Daughter-in-law", hi: "बहू", mr: "सून", hiPrep: "की", mrPrep: "ची" };
      return { en: "Child-in-law", hi: "दामाद / बहू", mr: "जावई / सून", hiPrep: "के", mrPrep: "चे" };
    }
    if (a === "spouse" && b === "parent") {
      if (gender === "male") return { en: "Father-in-law", hi: "ससुर", mr: "सासरे", hiPrep: "के", mrPrep: "चे" };
      if (gender === "female") return { en: "Mother-in-law", hi: "सास", mr: "सासू", hiPrep: "की", mrPrep: "ची" };
      return { en: "Parent-in-law", hi: "सास-ससुर", mr: "सासू-सासरे", hiPrep: "के", mrPrep: "चे" };
    }
  }
  return { en: "Relative", hi: "रिश्तेदार", mr: "नातेवाईक", hiPrep: "के", mrPrep: "चे" };
}

function computePrimaryRelationLabel(
  graph: GraphState,
  person: PersonNode,
  lang: KinshipLanguage = "en"
): string | null {
  const personById = new Map(graph.persons.map((p) => [p.id, p]));
  const duplicateNames = getDuplicateNameSet(graph.persons);
  const { parents, spouses, children, siblings } = getImmediateRelatives(
    graph,
    person.id,
    personById
  );

  // Tier 1: Prefer immediate named relatives so we never show "Relative's Child"
  // when another named parent, spouse, child, or sibling is directly attached.
  const namedParents = parents.filter((p) => !isUnnamedNode(p));
  if (namedParents.length > 0) {
    return formatBlankRelationLabel(
      "child",
      person.gender,
      formatNamedPair(namedParents, duplicateNames),
      0,
      lang
    );
  }

  const namedSpouses = spouses.filter((p) => !isUnnamedNode(p));
  if (namedSpouses.length > 0) {
    return formatBlankRelationLabel(
      "spouse",
      person.gender,
      formatNamedPair(namedSpouses, duplicateNames),
      0,
      lang
    );
  }

  const namedChildren = children.filter((p) => !isUnnamedNode(p));
  if (namedChildren.length > 0) {
    return formatBlankRelationLabel(
      "parent",
      person.gender,
      formatAnchorLabel(namedChildren[0], duplicateNames),
      children.length - 1,
      lang
    );
  }

  const namedSiblings = siblings.filter((p) => !isUnnamedNode(p));
  if (namedSiblings.length > 0) {
    return formatBlankRelationLabel(
      "sibling",
      person.gender,
      formatAnchorLabel(namedSiblings[0], duplicateNames),
      0,
      lang
    );
  }

  // Tier 2: Multi-hop nearest named relative via kinship/BFS (avoids "Child of Relative")
  const multiHopCandidates = findNearestNamedAnchors(graph, person.id, personById);
  if (multiHopCandidates.length > 0) {
    const withKinship = multiHopCandidates.find((c) =>
      computeKinship(graph, c.anchor.id, person.id)
    );
    const chosen = withKinship ?? multiHopCandidates[0];
    const anchorLabel = formatAnchorLabel(chosen.anchor, duplicateNames);
    const kinship = computeKinship(graph, chosen.anchor.id, person.id);
    const noun = kinship
      ? compactNounFromKinship(kinship, person.gender)
      : compactNounFromTwoHops(chosen.stepsFromAnchor, person.gender);
    return formatLocalizedAnchorNoun(anchorLabel, noun, lang);
  }

  return null;
}

/**
 * Produces a concise primary relationship descriptor (e.g. "Son of Rajesh & Sunita",
 * "Husband of Meena", "Mother of Kabir", "Brother of Priya").
 */
export function describePrimaryRelation(
  graph: GraphState,
  person: PersonNode
): string | null {
  return computePrimaryRelationLabel(graph, person, "en");
}

/**
 * Resolves the display title for any node:
 * returns the entered name when present, or dynamically builds
 * a relational label (e.g. "Son of Meena", "Brother of Rohit") when unnamed.
 */
export function resolveDisplayTitle(
  graph: GraphState,
  person: PersonNode,
  lang: KinshipLanguage = "en"
): string {
  if (!isUnnamedNode(person)) {
    return person.displayName.trim();
  }
  const rel = computePrimaryRelationLabel(graph, person, lang);
  if (rel) return rel;
  if (lang === "hi") return "अनाम सदस्य";
  if (lang === "mr") return "निनावी सदस्य";
  return "Unnamed Relative";
}

/**
 * Builds rich disambiguation context for pickers, search dropdowns, review cards,
 * and duplicate-name tree cards.
 */
export function describePersonContext(
  graph: GraphState,
  person: PersonNode,
  focalPersonId?: string | null,
  precomputedLineage?: { maternalIds: Set<string>; paternalIds: Set<string> }
): PersonContextInfo {
  const relationText = describePrimaryRelation(graph, person);

  let lineageSideLabel: string | null = null;
  const anchorId = focalPersonId ?? graph.rootPersonId;
  if (anchorId && anchorId !== person.id) {
    const buckets = precomputedLineage ?? computeLineageBuckets(graph, anchorId);
    const isMat = buckets.maternalIds.has(person.id);
    const isPat = buckets.paternalIds.has(person.id);
    if (isMat && !isPat) lineageSideLabel = "Mom's side";
    else if (isPat && !isMat) lineageSideLabel = "Dad's side";
  }

  const birthText = person.birthYear ? `b. ${person.birthYear}` : null;
  const parts = [relationText, lineageSideLabel, birthText].filter(
    (part): part is string => Boolean(part)
  );

  return {
    relationText,
    lineageSideLabel,
    birthText,
    fullContext: parts.join(" · "),
  };
}

/** Formats a single-line disambiguated `<option>` string for native `<select>` menus. */
export function formatPersonOptionLabel(
  graph: GraphState,
  person: PersonNode,
  focalPersonId?: string | null,
  precomputedLineage?: { maternalIds: Set<string>; paternalIds: Set<string> }
): string {
  const title = resolveDisplayTitle(graph, person, "en");
  const ctx = describePersonContext(
    graph,
    person,
    focalPersonId,
    precomputedLineage
  );
  if (isUnnamedNode(person)) {
    const extra = [ctx.lineageSideLabel, ctx.birthText]
      .filter(Boolean)
      .join(" · ");
    return extra ? `${title} — ${extra}` : title;
  }
  if (!ctx.fullContext) return title;
  return `${title} — ${ctx.fullContext}`;
}
