import type { Edge, Node } from "@xyflow/react";
import type {
  GenerationFlowData,
  PersonFlowData,
  UnionFlowData,
} from "./layout";
import { CARD_HEIGHT, CARD_WIDTH, UNION_HUB_SIZE } from "./tile-grid";
import { buildRoundedOrthogonalPath, type Waypoint } from "./tile-router";
import type { GraphState } from "./types";

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function buildBotanicalBranchPath(points: Waypoint[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  if (points.length === 2) {
    const [a, b] = points;
    const midY = (a.y + b.y) / 2;
    if (Math.abs(a.y - b.y) < 8) {
      return `M ${a.x} ${a.y} Q ${(a.x + b.x) / 2} ${a.y - 6} ${b.x} ${b.y}`;
    }
    return `M ${a.x} ${a.y} C ${a.x} ${midY}, ${b.x} ${midY}, ${b.x} ${b.y}`;
  }

  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const curr = points[i];
    const next = points[i + 1];
    const mx = (curr.x + next.x) / 2;
    const my = (curr.y + next.y) / 2;
    d += ` Q ${curr.x} ${curr.y} ${mx} ${my}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}

export interface TreeSvgExportOptions {
  theme?: "tile" | "organic";
  subtitle?: string;
}

/**
 * Generates a standalone, XSS-safe SVG document representing the current tree layout,
 * honoring bilateral branch colors, blank dashed nodes, generation pills, and theme.
 */
export function buildTreeSvg(
  title: string,
  nodes: Node<PersonFlowData | UnionFlowData | GenerationFlowData>[],
  edges: Edge[],
  options: TreeSvgExportOptions = {}
): string {
  const theme = options.theme ?? "tile";
  const organic = theme === "organic";

  const personNodes = nodes.filter((n) => n.type === "personNode");
  const unionNodes = nodes.filter((n) => n.type === "unionNode");
  const genNodes = nodes.filter((n) => n.type === "generationNode");

  if (personNodes.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="240" viewBox="0 0 600 240"><rect width="600" height="240" fill="${organic ? "#f4ebd6" : "#faf8f3"}"/><text x="300" y="120" text-anchor="middle" font-family="Georgia, serif" font-size="22" fill="#1e293b">${escapeXml(title)}</text></svg>`;
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const n of nodes) {
    const w =
      n.type === "personNode"
        ? CARD_WIDTH
        : n.type === "unionNode"
          ? UNION_HUB_SIZE
          : 72;
    const h =
      n.type === "personNode"
        ? CARD_HEIGHT
        : n.type === "unionNode"
          ? UNION_HUB_SIZE
          : 28;
    minX = Math.min(minX, n.position.x);
    minY = Math.min(minY, n.position.y);
    maxX = Math.max(maxX, n.position.x + w);
    maxY = Math.max(maxY, n.position.y + h);
  }

  const padX = 72;
  const headerH = 92;
  const padBottom = 64;
  const offsetX = padX - minX;
  const offsetY = headerH + 24 - minY;
  const width = Math.max(640, Math.round(maxX - minX + padX * 2));
  const height = Math.max(360, Math.round(maxY - minY + headerH + 24 + padBottom));

  const bg = organic ? "#f4ebd6" : "#faf8f3";
  const fontFamily = organic
    ? "Georgia, 'Times New Roman', serif"
    : "system-ui, -apple-system, 'Segoe UI', sans-serif";

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`
  );
  parts.push(`<rect width="${width}" height="${height}" fill="${bg}" />`);

  if (organic) {
    parts.push(
      `<rect x="18" y="18" width="${width - 36}" height="${height - 36}" rx="20" fill="none" stroke="#8a6d46" stroke-width="2" stroke-opacity="0.45" />`
    );
    parts.push(
      `<rect x="26" y="26" width="${width - 52}" height="${height - 52}" rx="14" fill="none" stroke="#6f8249" stroke-width="1" stroke-dasharray="6 4" stroke-opacity="0.4" />`
    );
  }

  // Title Header
  parts.push(
    `<text x="${width / 2}" y="52" text-anchor="middle" font-family="${fontFamily}" font-size="26" font-weight="700" fill="${organic ? "#3c2f1d" : "#0f172a"}">${escapeXml(title)}</text>`
  );
  if (options.subtitle) {
    parts.push(
      `<text x="${width / 2}" y="76" text-anchor="middle" font-family="${fontFamily}" font-size="13" fill="${organic ? "#6f5638" : "#64748b"}">${escapeXml(options.subtitle)}</text>`
    );
  }

  // Generation pills
  for (const gn of genNodes) {
    const gData = gn.data as GenerationFlowData;
    const x = gn.position.x + offsetX;
    const y = gn.position.y + offsetY;
    parts.push(
      `<rect x="${x}" y="${y}" width="64" height="24" rx="12" fill="${organic ? "#ebe0c6" : "#ffffff"}" stroke="${organic ? "#a5885c" : "#cbd5e1"}" stroke-width="1"/>`
    );
    parts.push(
      `<text x="${x + 32}" y="${y + 16}" text-anchor="middle" font-family="${fontFamily}" font-size="10" font-weight="700" fill="${organic ? "#5a462c" : "#475569"}">${escapeXml(gData.label ?? "")}</text>`
    );
  }

  // Edges
  for (const e of edges) {
    const wps = (e.data as { waypoints?: Waypoint[] } | undefined)?.waypoints;
    if (!wps || wps.length < 2) continue;
    const shifted = wps.map((p) => ({ x: p.x + offsetX, y: p.y + offsetY }));
    const d = organic
      ? buildBotanicalBranchPath(shifted)
      : buildRoundedOrthogonalPath(shifted, 10);
    const stroke =
      (typeof e.style?.stroke === "string" && e.style.stroke) ||
      (organic ? "#6b5134" : "#0f766e");
    const strokeWidth = organic ? 2.8 : 2.2;
    parts.push(
      `<path d="${d}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="${organic ? "0.85" : "1"}" />`
    );
  }

  // Union junction hubs
  for (const un of unionNodes) {
    const uData = un.data as UnionFlowData;
    const cx = un.position.x + offsetX + UNION_HUB_SIZE / 2;
    const cy = un.position.y + offsetY + UNION_HUB_SIZE / 2;
    parts.push(
      `<circle cx="${cx}" cy="${cy}" r="${UNION_HUB_SIZE / 2}" fill="${organic ? "#f9f1df" : "#ffffff"}" stroke="${escapeXml(uData.branchColor)}" stroke-width="2" />`
    );
    parts.push(
      `<circle cx="${cx}" cy="${cy}" r="3.5" fill="${escapeXml(organic ? "#7a9352" : uData.branchColor)}" />`
    );
  }

  // Person cards
  for (const pn of personNodes) {
    const d = pn.data as PersonFlowData;
    const x = pn.position.x + offsetX;
    const y = pn.position.y + offsetY;
    const label = d.resolvedName || d.person.displayName || "Unnamed Relative";
    const isBlank = Boolean(d.person.isPlaceholder || d.isUnnamed);
    const fill = organic
      ? d.lineageSide === "paternal"
        ? "#edf2f7"
        : d.lineageSide === "maternal"
          ? "#f9ebe8"
          : "#fbf4e4"
      : d.lineageSide === "paternal"
        ? "#EFF6FF"
        : d.lineageSide === "maternal"
          ? "#FFF1F2"
          : "#FFFFFF";
    const stroke = organic ? d.branchColor : d.branchColor;
    const yearLine = isBlank
      ? "Blank node"
      : d.person.birthYear
        ? !d.person.isLiving && d.person.deathYear
          ? `${d.person.birthYear}–${d.person.deathYear}`
          : `b. ${d.person.birthYear}${!d.person.isLiving ? " †" : ""}`
        : !d.person.isLiving
          ? "In loving memory"
          : "Year unknown";

    parts.push(
      `<rect x="${x}" y="${y}" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" rx="16" fill="${fill}" stroke="${escapeXml(stroke)}" stroke-width="2.5"${isBlank ? ' stroke-dasharray="6 4"' : ""} />`
    );
    // Avatar circle
    const acx = x + 34;
    const acy = y + CARD_HEIGHT / 2;
    parts.push(
      `<circle cx="${acx}" cy="${acy}" r="22" fill="${isBlank ? "#fef3c7" : escapeXml(stroke)}"${isBlank ? ' stroke="#f59e0b" stroke-width="2" stroke-dasharray="4 3"' : ""} />`
    );
    parts.push(
      `<text x="${acx}" y="${acy + 4}" text-anchor="middle" font-family="${fontFamily}" font-size="12" font-weight="700" fill="${isBlank ? "#b45309" : "#ffffff"}">${escapeXml(isBlank ? "?" : initials(label))}</text>`
    );

    // Name (truncate safely for SVG single/two line readability)
    const cleanName = label.length > 22 ? `${label.slice(0, 21)}…` : label;
    parts.push(
      `<text x="${x + 66}" y="${y + 39}" font-family="${fontFamily}" font-size="13" font-weight="700" fill="${organic ? "#2d2417" : "#0f172a"}">${escapeXml(cleanName)}</text>`
    );
    parts.push(
      `<text x="${x + 66}" y="${y + 57}" font-family="${fontFamily}" font-size="11" fill="${organic ? "#6f5638" : "#64748b"}">${escapeXml(yearLine)}</text>`
    );

    if (d.kinshipBadge) {
      const badge =
        d.kinshipBadge.length > 20
          ? `${d.kinshipBadge.slice(0, 19)}…`
          : d.kinshipBadge;
      parts.push(
        `<rect x="${x + CARD_WIDTH - 108}" y="${y - 10}" width="100" height="18" rx="9" fill="${escapeXml(stroke)}" />`
      );
      parts.push(
        `<text x="${x + CARD_WIDTH - 58}" y="${y + 2}" text-anchor="middle" font-family="${fontFamily}" font-size="9.5" font-weight="700" fill="#ffffff">${escapeXml(badge)}</text>`
      );
    }
  }

  parts.push("</svg>");
  return parts.join("\n");
}

function cleanGedcomText(val: string): string {
  return val.replace(/[\r\n]+/g, " ").trim();
}

/**
 * Generates a standard GEDCOM 5.5.1 text export of the family graph.
 */
export function buildGedcom(graph: GraphState): string {
  const lines: string[] = [
    "0 HEAD",
    "1 SOUR KinWeave",
    "2 NAME KinWeave Family Tree Creator",
    "1 GEDC",
    "2 VERS 5.5.1",
    "2 FORM LINEAGE-LINKED",
    "1 CHAR UTF-8",
    `1 NOTE ${cleanGedcomText(graph.title)}`,
  ];

  const indiIdByPersonId = new Map<string, string>();
  graph.persons.forEach((p, idx) => {
    indiIdByPersonId.set(p.id, `@I${idx + 1}@`);
  });

  const famIdByUnionId = new Map<string, string>();
  graph.unions.forEach((u, idx) => {
    famIdByUnionId.set(u.id, `@F${idx + 1}@`);
  });

  const famsByPerson = new Map<string, string[]>();
  const famcByPerson = new Map<string, string[]>();
  for (const u of graph.unions) {
    const fId = famIdByUnionId.get(u.id)!;
    for (const pid of u.partnerIds) {
      const list = famsByPerson.get(pid) ?? [];
      list.push(fId);
      famsByPerson.set(pid, list);
    }
    for (const cid of u.childIds) {
      const list = famcByPerson.get(cid) ?? [];
      list.push(fId);
      famcByPerson.set(cid, list);
    }
  }

  for (const p of graph.persons) {
    const iId = indiIdByPersonId.get(p.id)!;
    const rawName = cleanGedcomText(p.displayName || "Unnamed Relative");
    const tokens = rawName.split(/\s+/);
    const gedName =
      tokens.length >= 2
        ? `${tokens.slice(0, -1).join(" ")} /${tokens[tokens.length - 1]}/`
        : rawName;

    lines.push(`0 ${iId} INDI`);
    lines.push(`1 NAME ${gedName}`);
    lines.push(
      `1 SEX ${p.gender === "male" ? "M" : p.gender === "female" ? "F" : "U"}`
    );

    if (p.birthDate || p.birthYear) {
      lines.push("1 BIRT");
      lines.push(`2 DATE ${p.birthDate || p.birthYear}`);
    }
    if (!p.isLiving) {
      lines.push("1 DEAT Y");
      if (p.deathDate || p.deathYear) {
        lines.push(`2 DATE ${p.deathDate || p.deathYear}`);
      }
    }
    if (p.bio) {
      lines.push(`1 NOTE ${cleanGedcomText(p.bio)}`);
    }
    for (const fId of famsByPerson.get(p.id) ?? []) {
      lines.push(`1 FAMS ${fId}`);
    }
    for (const fId of famcByPerson.get(p.id) ?? []) {
      lines.push(`1 FAMC ${fId}`);
    }
  }

  for (const u of graph.unions) {
    const fId = famIdByUnionId.get(u.id)!;
    lines.push(`0 ${fId} FAM`);
    u.partnerIds.forEach((pid, idx) => {
      const person = graph.persons.find((p) => p.id === pid);
      const iId = indiIdByPersonId.get(pid);
      if (!iId) return;
      const tag =
        person?.gender === "female"
          ? "WIFE"
          : person?.gender === "male"
            ? "HUSB"
            : idx === 0
              ? "HUSB"
              : "WIFE";
      lines.push(`1 ${tag} ${iId}`);
    });
    for (const cid of u.childIds) {
      const iId = indiIdByPersonId.get(cid);
      if (iId) lines.push(`1 CHIL ${iId}`);
    }
    if (u.unionType === "marriage" || u.startYear) {
      lines.push("1 MARR");
      if (u.startYear) lines.push(`2 DATE ${u.startYear}`);
    }
    if (u.unionType === "divorced" || u.endYear) {
      lines.push("1 DIV");
      if (u.endYear) lines.push(`2 DATE ${u.endYear}`);
    }
  }

  lines.push("0 TRLR");
  return lines.join("\n");
}
