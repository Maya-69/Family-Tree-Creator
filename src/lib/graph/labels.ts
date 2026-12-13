import { computeLineageBuckets } from "./kinship";
import type { KinshipLanguage } from "./kinship-i18n";
import { normalizeName } from "./matcher";
import type { GenderOption, GraphState, PersonNode } from "./types";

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

function formatNamePair(list: PersonNode[]): string {
  const named = list.filter((p) => !isUnnamedNode(p));
  const source = named.length > 0 ? named : list;
  const names = source.map((p) =>
    isUnnamedNode(p) ? "Relative" : p.displayName.trim()
  );
  if (names.length === 0) return "";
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
    const prep = kind === "child" && gender === "female"
      ? "की"
      : kind === "sibling" && gender === "female"
        ? "की"
        : kind === "spouse" && gender === "female"
          ? "की"
          : kind === "parent" && gender === "female"
            ? "की"
            : kind === "parent" && gender === "male"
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
      (kind === "child" || kind === "sibling" || kind === "spouse" || kind === "parent") &&
      gender === "female"
        ? "ची"
        : kind === "parent" && gender === "male"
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
  return `${enRole} of ${anchorLabel}${suffix}`;
}

function computePrimaryRelationLabel(
  graph: GraphState,
  person: PersonNode,
  lang: KinshipLanguage = "en"
): string | null {
  const personById = new Map(graph.persons.map((p) => [p.id, p]));
  const { parents, spouses, children, siblings } = getImmediateRelatives(
    graph,
    person.id,
    personById
  );

  if (parents.length > 0) {
    return formatBlankRelationLabel(
      "child",
      person.gender,
      formatNamePair(parents),
      0,
      lang
    );
  }

  if (spouses.length > 0) {
    return formatBlankRelationLabel(
      "spouse",
      person.gender,
      formatNamePair(spouses),
      0,
      lang
    );
  }

  if (children.length > 0) {
    const first =
      children.find((c) => !isUnnamedNode(c)) ?? children[0];
    const anchor = isUnnamedNode(first) ? "Relative" : first.displayName.trim();
    return formatBlankRelationLabel(
      "parent",
      person.gender,
      anchor,
      children.length - 1,
      lang
    );
  }

  if (siblings.length > 0) {
    const first =
      siblings.find((s) => !isUnnamedNode(s)) ?? siblings[0];
    const anchor = isUnnamedNode(first) ? "Relative" : first.displayName.trim();
    return formatBlankRelationLabel(
      "sibling",
      person.gender,
      anchor,
      0,
      lang
    );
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
