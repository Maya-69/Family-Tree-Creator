import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import {
  clearPersonContent,
  computeComponents,
  connectRelation,
  deletePerson,
  mergePersons,
  reassignChildToUnion,
  unlinkRelation,
} from "@/lib/graph/components";
import { wouldCreateCycle } from "@/lib/graph/cycle";
import { resolveDisplayTitle } from "@/lib/graph/labels";
import { evaluateAnchorMatch } from "@/lib/graph/matcher";
import type {
  AnchorRelationType,
  ComponentCluster,
  GraphState,
  InviteRole,
  PersonNode,
  SubmissionRecord,
  UnionNode,
} from "@/lib/graph/types";
import {
  createMediaAccessToken,
  decryptTreeTokens,
  encryptTreeTokens,
  hashPassword,
  verifyPassword,
  type SessionUser,
  type TreeTokenSet,
} from "@/lib/security/auth";
import { sendTransactionalEmail } from "@/lib/security/email";
import { generateCapabilityToken, hashCapabilityToken } from "@/lib/security/tokens";
import type {
  adminReviewActionSchema,
  contributorSubmissionSchema,
  createTreeSchema,
  quickAddNodeSchema,
  updatePersonSchema,
} from "@/lib/security/validation";
import type { z } from "zod";
import { getDb, getSupabaseAdmin, isDatabaseConfigured } from "./index";
import {
  auditLogs,
  creatorAccounts,
  inviteLinks,
  persons,
  submissions,
  trees,
  unionChildren,
  unionPartners,
  unions,
} from "./schema";

export type CreateTreeInput = z.infer<typeof createTreeSchema>;
export type ContributorSubmissionInput = z.infer<typeof contributorSubmissionSchema>;
export type AdminReviewActionInput = z.infer<typeof adminReviewActionSchema>;
export type QuickAddNodeInput = z.infer<typeof quickAddNodeSchema>;
export type UpdatePersonInput = z.infer<typeof updatePersonSchema>;

export interface AccountTreeSummary {
  treeId: string;
  title: string;
  memberCount: number;
  createdAt: string;
  tokens: TreeTokenSet | null;
}

export interface TreeBundle {
  treeId: string;
  role: InviteRole;
  cloudMode: boolean;
  mediaToken?: string;
  shareTokens?: TreeTokenSet | null;
  graph: GraphState;
  components: ComponentCluster[];
  submissions: SubmissionRecord[];
}

export interface CreatedTreeResult {
  treeId: string;
  title: string;
  cloudMode: boolean;
  tokens: {
    admin: string;
    contributor: string;
    viewer: string;
  };
}

export interface SubmitBranchResult {
  status: "auto_linked" | "waiting_bridge" | "needs_review";
  message: string;
  createdPersonIds: string[];
  matchCandidate?: {
    personId: string;
    displayName: string;
    score: number;
  };
}

// ---------------------------------------------------------------------------
// Local File-Backed Dev Store (used ONLY when DATABASE_URL is not configured)
// ---------------------------------------------------------------------------

interface LocalTreeRecord {
  ownerAccountId?: string | null;
  encryptedTokens?: string | null;
  createdAt?: string;
  graph: GraphState;
  submissions: SubmissionRecord[];
  tokens: Array<{ tokenHash: string; role: InviteRole; revokedAt?: string | null }>;
}

interface LocalAccountRecord {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  emailVerifiedAt?: string | null;
  verificationTokenHash?: string | null;
  resetTokenHash?: string | null;
  resetTokenExpiresAt?: string | null;
  createdAt: string;
}

interface LocalStoreFile {
  accounts?: Record<string, LocalAccountRecord>;
  trees: Record<string, LocalTreeRecord>;
}

const LOCAL_STORE_PATH = path.join(process.cwd(), "data", "local-dev-store.json");

export const DEMO_TOKENS = {
  admin: "demo-admin-token",
  contributor: "demo-contrib-token",
  viewer: "demo-view-token",
} as const;

function buildSeededDemoRecord(): LocalTreeRecord {
  const treeId = "11111111-1111-4111-8111-111111111111";
  const graph: GraphState = {
    treeId,
    title: "Al-Mansoor & Khan Family",
    rootPersonId: "p_hassan",
    persons: [
      {
        id: "p_hassan",
        treeId,
        displayName: "Grandpa Hassan",
        birthYear: 1940,
        gender: "male",
        bio: "Patriarch, architect in Lahore & Cairo.",
        photoUrl: null,
        isLiving: false,
      },
      {
        id: "p_fatima",
        treeId,
        displayName: "Grandma Fatima",
        birthYear: 1944,
        gender: "female",
        bio: "Storyteller and family historian.",
        photoUrl: null,
        isLiving: true,
      },
      {
        id: "p_amina",
        treeId,
        displayName: "Amina Mansoor",
        birthYear: 1969,
        gender: "female",
        bio: "Pediatrician, loves gardening.",
        photoUrl: null,
        isLiving: true,
      },
      {
        id: "p_karim",
        treeId,
        displayName: "Karim Khan",
        birthYear: 1967,
        gender: "male",
        bio: "Civil engineer.",
        photoUrl: null,
        isLiving: true,
      },
      {
        id: "p_tariq",
        treeId,
        displayName: "Uncle Tariq",
        birthYear: 1972,
        gender: "male",
        bio: "Lives in Toronto with his family.",
        photoUrl: null,
        isLiving: true,
      },
      {
        id: "p_nadia",
        treeId,
        displayName: "Aunt Nadia",
        birthYear: 1975,
        gender: "female",
        bio: "Graphic designer.",
        photoUrl: null,
        isLiving: true,
      },
      {
        id: "p_maya",
        treeId,
        displayName: "Maya Khan",
        birthYear: 1998,
        gender: "female",
        bio: "Software builder & tree creator.",
        photoUrl: null,
        isLiving: true,
      },
      {
        id: "p_zayd",
        treeId,
        displayName: "Zayd Khan",
        birthYear: 2001,
        gender: "male",
        bio: "Grad student.",
        photoUrl: null,
        isLiving: true,
      },
      {
        id: "p_omar",
        treeId,
        displayName: "Omar Mansoor",
        birthYear: 2002,
        gender: "male",
        bio: "Photographer.",
        photoUrl: null,
        isLiving: true,
      },
      // Waiting cluster (not yet connected to main tree!)
      {
        id: "p_sara_wait",
        treeId,
        displayName: "Sara Mansoor",
        birthYear: 1999,
        gender: "female",
        bio: "Added from WhatsApp link — waiting for Great-Uncle Yusuf.",
        photoUrl: null,
        isLiving: true,
      },
      {
        id: "p_yusuf_stub",
        treeId,
        displayName: "Great-Uncle Yusuf",
        birthYear: 1946,
        gender: "male",
        bio: null,
        photoUrl: null,
        isLiving: false,
        isPlaceholder: true,
      },
    ],
    unions: [
      {
        id: "u_grandparents",
        treeId,
        unionType: "marriage",
        startYear: 1966,
        partnerIds: ["p_hassan", "p_fatima"],
        childIds: ["p_amina", "p_tariq"],
      },
      {
        id: "u_amina_karim",
        treeId,
        unionType: "marriage",
        startYear: 1995,
        partnerIds: ["p_amina", "p_karim"],
        childIds: ["p_maya", "p_zayd"],
      },
      {
        id: "u_tariq_nadia",
        treeId,
        unionType: "marriage",
        startYear: 1999,
        partnerIds: ["p_tariq", "p_nadia"],
        childIds: ["p_omar"],
      },
      {
        id: "u_waiting_branch",
        treeId,
        unionType: "unknown",
        startYear: null,
        partnerIds: ["p_yusuf_stub"],
        childIds: ["p_sara_wait"],
      },
    ],
  };

  return {
    graph,
    submissions: [
      {
        id: "sub_demo_wait",
        treeId,
        status: "waiting_bridge",
        submittedByName: "Sara Mansoor",
        anchorText: "Great-Uncle Yusuf",
        anchorRelation: "child_of_anchor",
        candidatePersonId: null,
        matchScore: null,
        clusterPersonIds: ["p_sara_wait", "p_yusuf_stub"],
        createdAt: new Date().toISOString(),
      },
    ],
    tokens: [
      { tokenHash: hashCapabilityToken(DEMO_TOKENS.admin), role: "admin" },
      { tokenHash: hashCapabilityToken(DEMO_TOKENS.contributor), role: "contributor" },
      { tokenHash: hashCapabilityToken(DEMO_TOKENS.viewer), role: "viewer" },
    ],
  };
}

function readLocalStore(): LocalStoreFile {
  try {
    if (fs.existsSync(LOCAL_STORE_PATH)) {
      const raw = fs.readFileSync(LOCAL_STORE_PATH, "utf8");
      const parsed = JSON.parse(raw) as LocalStoreFile;
      if (parsed && parsed.trees) return parsed;
    }
  } catch {
    // Fall through to re-seed cleanly
  }
  const seeded = buildSeededDemoRecord();
  const initial: LocalStoreFile = {
    trees: { [seeded.graph.treeId]: seeded },
  };
  writeLocalStore(initial);
  return initial;
}

function writeLocalStore(store: LocalStoreFile): void {
  fs.mkdirSync(path.dirname(LOCAL_STORE_PATH), { recursive: true });
  fs.writeFileSync(LOCAL_STORE_PATH, JSON.stringify(store, null, 2), "utf8");
}

function newUuid(): string {
  return crypto.randomUUID();
}

// ---------------------------------------------------------------------------
// Shared Cluster Application Helper (works identically on GraphState)
// ---------------------------------------------------------------------------

function deriveBirthYear(
  birthYear: number | null | undefined,
  birthDate: string | null | undefined
): number | null {
  if (typeof birthYear === "number" && Number.isFinite(birthYear)) {
    return birthYear;
  }
  if (birthDate && /^\d{4}/.test(birthDate)) {
    return Number(birthDate.slice(0, 4));
  }
  return null;
}

function resolvePersonName(
  rawName: string | undefined,
  isUnknownName: boolean | undefined
): { displayName: string; isPlaceholder: boolean } {
  const trimmed = (rawName ?? "").trim();
  if (isUnknownName || !trimmed) {
    return { displayName: "", isPlaceholder: true };
  }
  return { displayName: trimmed, isPlaceholder: false };
}

function applySubmissionToGraph(
  graph: GraphState,
  input: ContributorSubmissionInput
): {
  nextGraph: GraphState;
  createdPersonIds: string[];
  status: "auto_linked" | "waiting_bridge" | "needs_review";
  message: string;
  anchorText: string | null;
  candidatePersonId: string | null;
  candidatePersonIds: string[];
  matchScore: number | null;
  placeholderPersonId: string | null;
} {
  let working: GraphState = {
    ...graph,
    persons: [...graph.persons],
    unions: graph.unions.map((u) => ({
      ...u,
      partnerIds: [...u.partnerIds],
      childIds: [...u.childIds],
    })),
  };

  const tempToRealId = new Map<string, string>();
  const createdPersonIds: string[] = [];

  const selfId = newUuid();
  tempToRealId.set("self", selfId);
  createdPersonIds.push(selfId);

  const selfResolved = resolvePersonName(
    input.self.displayName,
    input.self.isUnknownName
  );

  working.persons.push({
    id: selfId,
    treeId: working.treeId,
    displayName: selfResolved.displayName,
    birthYear: deriveBirthYear(input.self.birthYear, input.self.birthDate),
    birthDate: input.self.birthDate ?? null,
    gender: input.self.gender,
    bio: input.self.bio ?? null,
    photoUrl: input.self.photoUrl ?? null,
    isLiving: input.self.isLiving,
    isPlaceholder: selfResolved.isPlaceholder,
  });

  // Insert immediate relatives and wire them to `selfId`
  for (const rel of input.immediateRelatives) {
    const relId = newUuid();
    tempToRealId.set(rel.tempId, relId);
    createdPersonIds.push(relId);

    const relResolved = resolvePersonName(
      rel.displayName,
      rel.isUnknownName
    );

    working.persons.push({
      id: relId,
      treeId: working.treeId,
      displayName: relResolved.displayName,
      birthYear: deriveBirthYear(rel.birthYear, rel.birthDate),
      birthDate: rel.birthDate ?? null,
      gender: rel.gender,
      bio: rel.bio ?? null,
      photoUrl: rel.photoUrl ?? null,
      isLiving: rel.isLiving ?? true,
      isPlaceholder: relResolved.isPlaceholder,
    });

    const anchorRelation: AnchorRelationType =
      rel.relationToSelf === "parent"
        ? "parent_of_anchor"
        : rel.relationToSelf === "child"
          ? "child_of_anchor"
          : rel.relationToSelf === "sibling"
            ? "sibling_of_anchor"
            : "spouse_of_anchor";

    working = connectRelation(working, relId, selfId, anchorRelation);
  }

  // Case 0: Explicitly unlinked ("Save on the side until in-between relatives are added")
  if (input.anchor.mode === "unlinked") {
    return {
      nextGraph: working,
      createdPersonIds,
      status: "waiting_bridge",
      message:
        "Saved safely in Waiting to Connect! They won't be falsely joined until the in-between family members are added.",
      anchorText: null,
      candidatePersonId: null,
      candidatePersonIds: [],
      matchScore: null,
      placeholderPersonId: null,
    };
  }

  const subjectId = tempToRealId.get(input.anchor.subjectTempId) ?? selfId;
  const createdSet = new Set(createdPersonIds);

  // Case 1: Explicit existing person picked from dropdown
  if (input.anchor.existingPersonId) {
    const exists = working.persons.some(
      (p) => p.id === input.anchor.existingPersonId && !createdSet.has(p.id)
    );
    if (!exists) {
      throw new Error("Selected anchor person was not found in this tree.");
    }
    working = connectRelation(
      working,
      subjectId,
      input.anchor.existingPersonId,
      input.anchor.relation,
      {
        sharedParentId: input.anchor.sharedParentId,
        targetUnionId: input.anchor.targetUnionId,
      }
    );
    const anchorPerson = working.persons.find(
      (p) => p.id === input.anchor.existingPersonId
    );
    return {
      nextGraph: working,
      createdPersonIds,
      status: "auto_linked",
      message: `Connected directly to ${anchorPerson?.displayName ?? "the main tree"}!`,
      anchorText: anchorPerson?.displayName ?? null,
      candidatePersonId: input.anchor.existingPersonId,
      candidatePersonIds: [input.anchor.existingPersonId],
      matchScore: 1,
      placeholderPersonId: null,
    };
  }

  // Case 2: Typed common relative name -> run fuzzy matcher against existing tree
  const anchorName = input.anchor.anchorName?.trim() || "";
  if (!anchorName) {
    return {
      nextGraph: working,
      createdPersonIds,
      status: "waiting_bridge",
      message: "Saved to Waiting to Connect tray until a common relative is added.",
      anchorText: null,
      candidatePersonId: null,
      candidatePersonIds: [],
      matchScore: null,
      placeholderPersonId: null,
    };
  }

  const neighborNames = working.persons
    .filter((p) => createdSet.has(p.id))
    .map((p) => p.displayName);

  const evaluation = evaluateAnchorMatch(working, {
    displayName: anchorName,
    birthYear: input.anchor.anchorBirthYear ?? null,
    neighborNames,
    excludeIds: createdPersonIds,
  });

  const top = evaluation.topCandidate;
  if (evaluation.outcome === "auto_link" && top) {
    working = connectRelation(working, subjectId, top.personId, input.anchor.relation);
    return {
      nextGraph: working,
      createdPersonIds,
      status: "auto_linked",
      message: `Automatically matched "${anchorName}" to ${top.displayName} and stitched into the tree!`,
      anchorText: anchorName,
      candidatePersonId: top.personId,
      candidatePersonIds: [top.personId],
      matchScore: top.score,
      placeholderPersonId: null,
    };
  }

  // Otherwise create a placeholder anchor inside the contributor's floating cluster
  const placeholderId = newUuid();
  createdPersonIds.push(placeholderId);
  working.persons.push({
    id: placeholderId,
    treeId: working.treeId,
    displayName: anchorName,
    birthYear: input.anchor.anchorBirthYear ?? null,
    gender: "unspecified",
    bio: null,
    photoUrl: null,
    isLiving: true,
    isPlaceholder: true,
  });
  working = connectRelation(working, subjectId, placeholderId, input.anchor.relation);

  if (evaluation.outcome === "needs_review" && top) {
    const candidateIds = evaluation.reviewCandidates.map((c) => c.personId);
    const reviewMsg = evaluation.ambiguous
      ? `Found ${candidateIds.length} possible "${anchorName}" matches in the tree — parked safely for the tree creator to confirm the right person.`
      : `Parked safely in Waiting Tray and flagged possible match "${top.displayName}" for the tree creator to confirm.`;
    return {
      nextGraph: working,
      createdPersonIds,
      status: "needs_review",
      message: reviewMsg,
      anchorText: anchorName,
      candidatePersonId: top.personId,
      candidatePersonIds: candidateIds,
      matchScore: top.score,
      placeholderPersonId: placeholderId,
    };
  }

  return {
    nextGraph: working,
    createdPersonIds,
    status: "waiting_bridge",
    message: `Saved in Waiting to Connect! Once someone adds "${anchorName}", this branch will snap into the tree.`,
    anchorText: anchorName,
    candidatePersonId: null,
    candidatePersonIds: [],
    matchScore: top?.score ?? null,
    placeholderPersonId: placeholderId,
  };
}

// ---------------------------------------------------------------------------
// Public Repository Operations (Postgres OR Local Dev Store)
// ---------------------------------------------------------------------------

const tokenCache = new Map<
  string,
  { treeId: string; role: InviteRole; expiresAt: number }
>();

export async function resolveInviteToken(
  token: string
): Promise<{ treeId: string; role: InviteRole } | null> {
  const tokenHash = hashCapabilityToken(token);
  const db = getDb();

  if (!db) {
    const store = readLocalStore();
    for (const [treeId, record] of Object.entries(store.trees)) {
      const match = record.tokens.find(
        (t) => t.tokenHash === tokenHash && !t.revokedAt
      );
      if (match) return { treeId, role: match.role };
    }
    return null;
  }

  const now = Date.now();
  const cached = tokenCache.get(tokenHash);
  if (cached && cached.expiresAt > now) {
    return { treeId: cached.treeId, role: cached.role };
  }

  const rows = await db
    .select({
      treeId: inviteLinks.treeId,
      role: inviteLinks.role,
    })
    .from(inviteLinks)
    .where(and(eq(inviteLinks.tokenHash, tokenHash), isNull(inviteLinks.revokedAt)))
    .limit(1);

  if (rows.length === 0) return null;
  const result = { treeId: rows[0].treeId, role: rows[0].role as InviteRole };
  tokenCache.set(tokenHash, { ...result, expiresAt: now + 60 * 1000 });
  return result;
}

export async function createTree(
  input: CreateTreeInput,
  ownerAccountId?: string | null
): Promise<CreatedTreeResult> {
  const adminToken = generateCapabilityToken();
  const contributorToken = generateCapabilityToken();
  const viewerToken = generateCapabilityToken();
  const tokenSet: TreeTokenSet = {
    admin: adminToken,
    contributor: contributorToken,
    viewer: viewerToken,
  };
  const encryptedTokens = encryptTreeTokens(tokenSet);

  const db = getDb();
  if (!db) {
    const store = readLocalStore();
    const treeId = newUuid();
    const rootPersonId = newUuid();
    store.trees[treeId] = {
      ownerAccountId: ownerAccountId ?? null,
      encryptedTokens,
      createdAt: new Date().toISOString(),
      graph: {
        treeId,
        title: input.title,
        rootPersonId,
        persons: [
          {
            id: rootPersonId,
            treeId,
            displayName: input.creatorName,
            birthYear: deriveBirthYear(input.creatorBirthYear, input.creatorBirthDate),
            birthDate: input.creatorBirthDate ?? null,
            gender: input.creatorGender,
            bio: "Tree Creator",
            photoUrl: input.creatorPhotoUrl ?? null,
            isLiving: true,
          },
        ],
        unions: [],
      },
      submissions: [],
      tokens: [
        { tokenHash: hashCapabilityToken(adminToken), role: "admin" },
        { tokenHash: hashCapabilityToken(contributorToken), role: "contributor" },
        { tokenHash: hashCapabilityToken(viewerToken), role: "viewer" },
      ],
    };
    writeLocalStore(store);
    return {
      treeId,
      title: input.title,
      cloudMode: false,
      tokens: tokenSet,
    };
  }

  let validOwnerId: string | null = null;
  if (ownerAccountId) {
    const [acct] = await db
      .select({ id: creatorAccounts.id })
      .from(creatorAccounts)
      .where(eq(creatorAccounts.id, ownerAccountId))
      .limit(1);
    validOwnerId = acct ? acct.id : null;
  }

  const created = await db.transaction(async (tx) => {
    const [treeRow] = await tx
      .insert(trees)
      .values({
        title: input.title,
        ownerAccountId: validOwnerId,
        encryptedTokens,
      })
      .returning();

    const [rootPerson] = await tx
      .insert(persons)
      .values({
        treeId: treeRow.id,
        displayName: input.creatorName,
        birthYear: deriveBirthYear(input.creatorBirthYear, input.creatorBirthDate),
        birthDate: input.creatorBirthDate ?? null,
        gender: input.creatorGender,
        bio: "Tree Creator",
        photoUrl: input.creatorPhotoUrl ?? null,
        isLiving: true,
      })
      .returning();

    await Promise.all([
      tx
        .update(trees)
        .set({ rootPersonId: rootPerson.id })
        .where(eq(trees.id, treeRow.id)),
      tx.insert(inviteLinks).values([
        {
          treeId: treeRow.id,
          tokenHash: hashCapabilityToken(adminToken),
          role: "admin",
        },
        {
          treeId: treeRow.id,
          tokenHash: hashCapabilityToken(contributorToken),
          role: "contributor",
        },
        {
          treeId: treeRow.id,
          tokenHash: hashCapabilityToken(viewerToken),
          role: "viewer",
        },
      ]),
      tx.insert(auditLogs).values({
        treeId: treeRow.id,
        actorRole: "admin",
        action: "create_tree",
        snapshotJson: { title: input.title, rootPersonId: rootPerson.id },
      }),
    ]);

    return treeRow;
  });

  return {
    treeId: created.id,
    title: created.title,
    cloudMode: true,
    tokens: tokenSet,
  };
}

async function loadPostgresGraph(treeId: string): Promise<{
  graph: GraphState;
  submissions: SubmissionRecord[];
} | null> {
  const db = getDb()!;
  const [[treeRow], personRows, unionRows, subRows] = await Promise.all([
    db.select().from(trees).where(eq(trees.id, treeId)).limit(1),
    db.select().from(persons).where(eq(persons.treeId, treeId)),
    db.select().from(unions).where(eq(unions.treeId, treeId)),
    db
      .select()
      .from(submissions)
      .where(eq(submissions.treeId, treeId))
      .orderBy(desc(submissions.createdAt))
      .limit(50),
  ]);

  if (!treeRow) return null;

  const unionIds = unionRows.map((u) => u.id);
  const partnerMap = new Map<string, string[]>();
  const childMap = new Map<string, string[]>();

  if (unionIds.length > 0) {
    const [allPartners, allChildren] = await Promise.all([
      db.select().from(unionPartners).where(inArray(unionPartners.unionId, unionIds)),
      db.select().from(unionChildren).where(inArray(unionChildren.unionId, unionIds)),
    ]);

    for (const row of allPartners) {
      const list = partnerMap.get(row.unionId) ?? [];
      list.push(row.personId);
      partnerMap.set(row.unionId, list);
    }

    for (const row of allChildren) {
      const list = childMap.get(row.unionId) ?? [];
      list.push(row.personId);
      childMap.set(row.unionId, list);
    }
  }

  const graph: GraphState = {
    treeId: treeRow.id,
    title: treeRow.title,
    rootPersonId: treeRow.rootPersonId,
    layoutOverrides: treeRow.layoutOverrides ?? { nodes: {}, edges: {} },
    persons: personRows.map((p) => ({
      id: p.id,
      treeId: p.treeId,
      displayName: p.displayName,
      birthYear: p.birthYear,
      birthDate: p.birthDate,
      gender: p.gender as PersonNode["gender"],
      bio: p.bio,
      photoUrl: p.photoUrl,
      isLiving: p.isLiving,
      deathYear: p.deathYear,
      deathDate: p.deathDate,
      isPlaceholder: p.isPlaceholder,
      isLocked: p.isLocked,
      lastEditedByRole: p.lastEditedByRole,
    })),
    unions: unionRows.map((u) => ({
      id: u.id,
      treeId: u.treeId,
      unionType: u.unionType as UnionNode["unionType"],
      startYear: u.startYear,
      endYear: u.endYear,
      partnerIds: partnerMap.get(u.id) ?? [],
      childIds: childMap.get(u.id) ?? [],
    })),
  };

  const subRecords: SubmissionRecord[] = subRows.map((s) => {
    const payload = (s.payloadJson ?? {}) as Record<string, unknown>;
    const rawIds = Array.isArray(payload.candidateIds)
      ? payload.candidateIds.filter((id): id is string => typeof id === "string")
      : [];
    const candidatePersonIds =
      rawIds.length > 0
        ? rawIds
        : s.candidatePersonId
          ? [s.candidatePersonId]
          : [];
    return {
      id: s.id,
      treeId: s.treeId,
      status: s.status as SubmissionRecord["status"],
      submittedByName: s.submittedByName,
      anchorText: s.anchorText,
      anchorRelation: s.anchorRelation as AnchorRelationType | null,
      candidatePersonId: s.candidatePersonId,
      candidatePersonIds,
      matchScore: s.matchScore,
      clusterPersonIds: s.clusterPersonIds ?? [],
      createdAt: s.createdAt.toISOString(),
    };
  });

  return { graph, submissions: subRecords };
}

type DbExecutor = Pick<
  NonNullable<ReturnType<typeof getDb>>,
  "insert" | "update" | "delete"
>;

async function syncGraphInTx(
  tx: DbExecutor,
  treeId: string,
  prevGraph: GraphState,
  nextGraph: GraphState
): Promise<void> {
  const prevById = new Map(prevGraph.persons.map((p) => [p.id, p]));
  const nextIds = new Set(nextGraph.persons.map((p) => p.id));

  const newPersons = nextGraph.persons.filter((p) => !prevById.has(p.id));
  const changedPersons = nextGraph.persons.filter((p) => {
    const old = prevById.get(p.id);
    if (!old) return false;
    return (
      old.displayName !== p.displayName ||
      old.birthYear !== p.birthYear ||
      old.birthDate !== p.birthDate ||
      old.gender !== p.gender ||
      old.bio !== p.bio ||
      old.photoUrl !== p.photoUrl ||
      old.isLiving !== p.isLiving ||
      old.deathYear !== (p.deathYear ?? null) ||
      old.deathDate !== (p.deathDate ?? null) ||
      Boolean(old.isPlaceholder) !== Boolean(p.isPlaceholder) ||
      Boolean(old.isLocked) !== Boolean(p.isLocked) ||
      (old.lastEditedByRole ?? null) !== (p.lastEditedByRole ?? null)
    );
  });
  const removedIds = prevGraph.persons
    .filter((p) => !nextIds.has(p.id))
    .map((p) => p.id);

  // Batch person mutations
  const personOps: Promise<unknown>[] = [];
  if (newPersons.length > 0) {
    personOps.push(
      tx.insert(persons).values(
        newPersons.map((p) => ({
          id: p.id,
          treeId,
          displayName: p.displayName,
          birthYear: p.birthYear,
          birthDate: p.birthDate ?? null,
          gender: p.gender,
          bio: p.bio,
          photoUrl: p.photoUrl,
          isLiving: p.isLiving,
          deathYear: p.deathYear ?? null,
          deathDate: p.deathDate ?? null,
          isPlaceholder: Boolean(p.isPlaceholder),
          isLocked: Boolean(p.isLocked),
          lastEditedByRole: p.lastEditedByRole ?? null,
        }))
      )
    );
  }
  for (const p of changedPersons) {
    personOps.push(
      tx
        .update(persons)
        .set({
          displayName: p.displayName,
          birthYear: p.birthYear,
          birthDate: p.birthDate ?? null,
          gender: p.gender,
          bio: p.bio,
          photoUrl: p.photoUrl,
          isLiving: p.isLiving,
          deathYear: p.deathYear ?? null,
          deathDate: p.deathDate ?? null,
          isPlaceholder: Boolean(p.isPlaceholder),
          isLocked: Boolean(p.isLocked),
          lastEditedByRole: p.lastEditedByRole ?? null,
        })
        .where(eq(persons.id, p.id))
    );
  }
  if (removedIds.length > 0) {
    personOps.push(tx.delete(persons).where(inArray(persons.id, removedIds)));
  }

  // Batch-replace unions cleanly in 3 total queries instead of 3*N sequential loops
  await Promise.all([
    ...personOps,
    tx.delete(unions).where(eq(unions.treeId, treeId)),
  ]);

  if (nextGraph.unions.length > 0) {
    const unionRowsToInsert = nextGraph.unions.map((u) => ({
      id: /^[0-9a-f-]{36}$/i.test(u.id) ? u.id : newUuid(),
      treeId,
      unionType: u.unionType,
      startYear: u.startYear,
      endYear: u.endYear ?? null,
    }));
    await tx.insert(unions).values(unionRowsToInsert);

    const partnerRows: Array<{ unionId: string; personId: string }> = [];
    const childRows: Array<{
      unionId: string;
      personId: string;
      birthOrder: number;
    }> = [];

    nextGraph.unions.forEach((u, i) => {
      const unionUuid = unionRowsToInsert[i].id;
      for (const personId of u.partnerIds) {
        partnerRows.push({ unionId: unionUuid, personId });
      }
      u.childIds.forEach((personId, idx) => {
        childRows.push({ unionId: unionUuid, personId, birthOrder: idx + 1 });
      });
    });

    await Promise.all([
      partnerRows.length > 0
        ? tx.insert(unionPartners).values(partnerRows)
        : Promise.resolve(),
      childRows.length > 0
        ? tx.insert(unionChildren).values(childRows)
        : Promise.resolve(),
    ]);
  }
}

export async function getTreeBundle(
  treeId: string,
  role: InviteRole
): Promise<TreeBundle | null> {
  if (!isDatabaseConfigured()) {
    const store = readLocalStore();
    const record = store.trees[treeId];
    if (!record) return null;

    const components = computeComponents(record.graph);
    const visibleSubmissions =
      role === "admin"
        ? record.submissions
        : record.submissions.filter((s) => s.status === "waiting_bridge");

    return {
      treeId,
      role,
      cloudMode: false,
      mediaToken: createMediaAccessToken(treeId),
      shareTokens:
        role === "admin" ? decryptTreeTokens(record.encryptedTokens) : undefined,
      graph: record.graph,
      components,
      submissions: visibleSubmissions,
    };
  }

  const loaded = await loadPostgresGraph(treeId);
  if (!loaded) return null;

  let shareTokens: TreeTokenSet | null | undefined;
  if (role === "admin") {
    const db = getDb()!;
    const [tRow] = await db
      .select({ encryptedTokens: trees.encryptedTokens })
      .from(trees)
      .where(eq(trees.id, treeId))
      .limit(1);
    shareTokens = decryptTreeTokens(tRow?.encryptedTokens);
  }

  const components = computeComponents(loaded.graph);
  const visibleSubmissions =
    role === "admin"
      ? loaded.submissions
      : loaded.submissions.filter((s) => s.status === "waiting_bridge");

  return {
    treeId,
    role,
    cloudMode: true,
    mediaToken: createMediaAccessToken(treeId),
    shareTokens,
    graph: loaded.graph,
    components,
    submissions: visibleSubmissions,
  };
}

export async function submitBranch(
  treeId: string,
  input: ContributorSubmissionInput
): Promise<SubmitBranchResult> {
  const db = getDb();

  if (!db) {
    const store = readLocalStore();
    const record = store.trees[treeId];
    if (!record) throw new Error("Tree not found");

    const applied = applySubmissionToGraph(record.graph, input);
    record.graph = applied.nextGraph;
    const selfNode = applied.nextGraph.persons.find(
      (p) => p.id === applied.createdPersonIds[0]
    );
    const submittedByLabel =
      input.self.displayName.trim() ||
      (selfNode ? resolveDisplayTitle(applied.nextGraph, selfNode) : "Unnamed Relative");

    record.submissions.unshift({
      id: newUuid(),
      treeId,
      status: applied.status,
      submittedByName: submittedByLabel,
      anchorText: applied.anchorText,
      anchorRelation: input.anchor.relation,
      candidatePersonId: applied.candidatePersonId,
      candidatePersonIds: applied.candidatePersonIds,
      matchScore: applied.matchScore,
      clusterPersonIds: applied.createdPersonIds,
      createdAt: new Date().toISOString(),
    });
    writeLocalStore(store);

    const candidate = applied.candidatePersonId
      ? applied.nextGraph.persons.find((p) => p.id === applied.candidatePersonId)
      : undefined;

    return {
      status: applied.status,
      message: applied.message,
      createdPersonIds: applied.createdPersonIds,
      matchCandidate:
        candidate && applied.matchScore !== null
          ? {
              personId: candidate.id,
              displayName: candidate.displayName,
              score: applied.matchScore,
            }
          : undefined,
    };
  }

  const loaded = await loadPostgresGraph(treeId);
  if (!loaded) throw new Error("Tree not found");

  const applied = applySubmissionToGraph(loaded.graph, input);

  const selfNode = applied.nextGraph.persons.find(
    (p) => p.id === applied.createdPersonIds[0]
  );
  const submittedByLabel =
    input.self.displayName.trim() ||
    (selfNode ? resolveDisplayTitle(applied.nextGraph, selfNode) : "Unnamed Relative");

  await db.transaction(async (tx) => {
    await syncGraphInTx(tx, treeId, loaded.graph, applied.nextGraph);
    await Promise.all([
      tx.insert(submissions).values({
        treeId,
        status: applied.status,
        submittedByName: submittedByLabel,
        anchorText: applied.anchorText,
        anchorRelation: input.anchor.relation,
        candidatePersonId: applied.candidatePersonId,
        matchScore: applied.matchScore,
        clusterPersonIds: applied.createdPersonIds,
        payloadJson: {
          placeholderPersonId: applied.placeholderPersonId,
          candidateIds: applied.candidatePersonIds,
        },
      }),
      tx.insert(auditLogs).values({
        treeId,
        actorRole: "contributor",
        action: "submit_branch",
        snapshotJson: {
          status: applied.status,
          createdPersonIds: applied.createdPersonIds,
        },
      }),
    ]);
  });

  const candidate = applied.candidatePersonId
    ? applied.nextGraph.persons.find((p) => p.id === applied.candidatePersonId)
    : undefined;

  return {
    status: applied.status,
    message: applied.message,
    createdPersonIds: applied.createdPersonIds,
    matchCandidate:
      candidate && applied.matchScore !== null
        ? {
            personId: candidate.id,
            displayName: candidate.displayName,
            score: applied.matchScore,
          }
        : undefined,
  };
}

export async function performAdminReview(
  treeId: string,
  action: AdminReviewActionInput
): Promise<void> {
  const db = getDb();

  if (!db) {
    const store = readLocalStore();
    const record = store.trees[treeId];
    if (!record) throw new Error("Tree not found");

    if (action.action === "keep_separate") {
      const sub = record.submissions.find((s) => s.id === action.submissionId);
      if (sub) sub.status = "approved";
      writeLocalStore(store);
      return;
    }

    if (action.action === "approve_merge") {
      const sub = record.submissions.find((s) => s.id === action.submissionId);
      if (!sub) throw new Error("Submission not found");
      const stubId = sub.clusterPersonIds.find((id) =>
        record.graph.persons.some((p) => p.id === id && p.isPlaceholder)
      );
      if (stubId) {
        record.graph = mergePersons(record.graph, action.targetPersonId, stubId);
      }
      sub.status = "approved";
      writeLocalStore(store);
      return;
    }

    if (action.action === "link_persons") {
      if (
        action.relation === "child_of_anchor" &&
        wouldCreateCycle(record.graph, action.anchorPersonId, action.subjectPersonId)
      ) {
        throw new Error("Cannot link: would create an ancestor cycle.");
      }
      if (
        action.relation === "parent_of_anchor" &&
        wouldCreateCycle(record.graph, action.subjectPersonId, action.anchorPersonId)
      ) {
        throw new Error("Cannot link: would create an ancestor cycle.");
      }
      record.graph = connectRelation(
        record.graph,
        action.subjectPersonId,
        action.anchorPersonId,
        action.relation,
        {
          sharedParentId: action.sharedParentId,
          targetUnionId: action.targetUnionId,
        }
      );
      const mainIds = new Set(
        computeComponents(record.graph).find((c) => c.isMain)?.personIds ?? []
      );
      for (const s of record.submissions) {
        if (
          (s.status === "waiting_bridge" || s.status === "needs_review") &&
          s.clusterPersonIds.some((id) => mainIds.has(id))
        ) {
          s.status = "approved";
        }
      }
      writeLocalStore(store);
      return;
    }

    if (action.action === "unlink_persons") {
      record.graph = unlinkRelation(
        record.graph,
        action.subjectPersonId,
        action.otherPersonId,
        action.kind
      );
      writeLocalStore(store);
      return;
    }

    if (action.action === "reassign_child_union") {
      record.graph = reassignChildToUnion(
        record.graph,
        action.childPersonId,
        action.parentPersonId,
        action.targetUnionId
      );
      writeLocalStore(store);
      return;
    }

    if (action.action === "update_union") {
      const union = record.graph.unions.find((u) => u.id === action.unionId);
      if (!union) throw new Error("Union not found");
      union.unionType = action.unionType;
      union.startYear = action.startYear ?? null;
      union.endYear = action.endYear ?? null;
      writeLocalStore(store);
      return;
    }

    if (action.action === "merge_persons") {
      record.graph = mergePersons(
        record.graph,
        action.canonicalPersonId,
        action.duplicatePersonId
      );
      for (const s of record.submissions) {
        if (
          (s.status === "waiting_bridge" || s.status === "needs_review") &&
          s.clusterPersonIds.includes(action.duplicatePersonId)
        ) {
          s.status = "approved";
        }
      }
      writeLocalStore(store);
      return;
    }

    if (action.action === "clear_person") {
      record.graph = clearPersonContent(record.graph, action.personId);
      writeLocalStore(store);
      return;
    }

    if (action.action === "delete_person") {
      record.graph = deletePerson(record.graph, action.personId, {
        cascadeDependents: action.mode === "cascade",
      });
      const survivingIds = new Set(record.graph.persons.map((p) => p.id));
      for (const s of record.submissions) {
        if (
          s.clusterPersonIds.length > 0 &&
          !s.clusterPersonIds.some((id) => survivingIds.has(id))
        ) {
          s.status = "rejected";
        }
      }
      writeLocalStore(store);
      return;
    }

    if (action.action === "save_layout_overrides") {
      record.graph.layoutOverrides = action.layoutOverrides;
      writeLocalStore(store);
      return;
    }

    if (action.action === "reset_layout_overrides") {
      record.graph.layoutOverrides = { nodes: {}, edges: {} };
      writeLocalStore(store);
      return;
    }

    if (action.action === "set_root_person") {
      if (!record.graph.persons.some((p) => p.id === action.rootPersonId)) {
        throw new Error("Root person not found in this tree.");
      }
      record.graph.rootPersonId = action.rootPersonId;
      writeLocalStore(store);
      return;
    }

    if (action.action === "restore_snapshot") {
      throw new Error("Snapshot restore requires database-backed audit history.");
    }
  }

  const loaded = await loadPostgresGraph(treeId);
  if (!loaded) throw new Error("Tree not found");

  if (action.action === "keep_separate") {
    await db!
      .update(submissions)
      .set({ status: "approved" })
      .where(and(eq(submissions.id, action.submissionId), eq(submissions.treeId, treeId)));
    return;
  }

  if (action.action === "approve_merge") {
    const [sub] = await db!
      .select()
      .from(submissions)
      .where(and(eq(submissions.id, action.submissionId), eq(submissions.treeId, treeId)))
      .limit(1);
    if (!sub) throw new Error("Submission not found");

    const payloadObj = (sub.payloadJson ?? {}) as Record<string, unknown>;
    const explicitStubId =
      typeof payloadObj.placeholderPersonId === "string"
        ? payloadObj.placeholderPersonId
        : null;
    const stubId =
      (explicitStubId &&
      loaded.graph.persons.some((p) => p.id === explicitStubId)
        ? explicitStubId
        : null) ??
      (sub.clusterPersonIds ?? []).find((id) =>
        loaded.graph.persons.some((p) => p.id === id && p.isPlaceholder)
      );
    await db!.transaction(async (tx) => {
      if (stubId) {
        const nextGraph = mergePersons(loaded.graph, action.targetPersonId, stubId);
        await syncGraphInTx(tx, treeId, loaded.graph, nextGraph);
      }

      await Promise.all([
        tx
          .update(submissions)
          .set({ status: "approved" })
          .where(eq(submissions.id, sub.id)),
        tx.insert(auditLogs).values({
          treeId,
          actorRole: "admin",
          action: "approve_merge",
          snapshotJson: { submissionId: sub.id, targetPersonId: action.targetPersonId },
        }),
      ]);
    });
    return;
  }

  if (action.action === "link_persons") {
    const nextGraph = connectRelation(
      loaded.graph,
      action.subjectPersonId,
      action.anchorPersonId,
      action.relation,
      {
        sharedParentId: action.sharedParentId,
        targetUnionId: action.targetUnionId,
      }
    );
    const mainIds = new Set(
      computeComponents(nextGraph).find((c) => c.isMain)?.personIds ?? []
    );
    const connectedSubIds = loaded.submissions
      .filter(
        (s) =>
          (s.status === "waiting_bridge" || s.status === "needs_review") &&
          s.clusterPersonIds.some((id) => mainIds.has(id))
      )
      .map((s) => s.id);

    await db!.transaction(async (tx) => {
      await syncGraphInTx(tx, treeId, loaded.graph, nextGraph);
      const ops: Promise<unknown>[] = [
        tx.insert(auditLogs).values({
          treeId,
          actorRole: "admin",
          action: "link_persons",
          snapshotJson: {
            subjectPersonId: action.subjectPersonId,
            anchorPersonId: action.anchorPersonId,
            relation: action.relation,
          },
        }),
      ];
      if (connectedSubIds.length > 0) {
        ops.push(
          tx
            .update(submissions)
            .set({ status: "approved" })
            .where(inArray(submissions.id, connectedSubIds))
        );
      }
      await Promise.all(ops);
    });
    return;
  }

  if (action.action === "unlink_persons") {
    const nextGraph = unlinkRelation(
      loaded.graph,
      action.subjectPersonId,
      action.otherPersonId,
      action.kind
    );
    await db!.transaction(async (tx) => {
      await syncGraphInTx(tx, treeId, loaded.graph, nextGraph);
      await tx.insert(auditLogs).values({
        treeId,
        actorRole: "admin",
        action: "unlink_persons",
        snapshotJson: {
          subjectPersonId: action.subjectPersonId,
          otherPersonId: action.otherPersonId,
          kind: action.kind,
        },
      });
    });
    return;
  }

  if (action.action === "reassign_child_union") {
    const nextGraph = reassignChildToUnion(
      loaded.graph,
      action.childPersonId,
      action.parentPersonId,
      action.targetUnionId
    );
    await db!.transaction(async (tx) => {
      await syncGraphInTx(tx, treeId, loaded.graph, nextGraph);
      await tx.insert(auditLogs).values({
        treeId,
        actorRole: "admin",
        action: "reassign_child_union",
        snapshotJson: {
          childPersonId: action.childPersonId,
          parentPersonId: action.parentPersonId,
          targetUnionId: action.targetUnionId,
        },
      });
    });
    return;
  }

  if (action.action === "update_union") {
    await db!
      .update(unions)
      .set({
        unionType: action.unionType,
        startYear: action.startYear ?? null,
        endYear: action.endYear ?? null,
      })
      .where(and(eq(unions.id, action.unionId), eq(unions.treeId, treeId)));
    await db!.insert(auditLogs).values({
      treeId,
      actorRole: "admin",
      action: "update_union",
      snapshotJson: {
        unionId: action.unionId,
        unionType: action.unionType,
        startYear: action.startYear ?? null,
        endYear: action.endYear ?? null,
      },
    });
    return;
  }

  if (action.action === "merge_persons") {
    const duplicatePerson = loaded.graph.persons.find(
      (p) => p.id === action.duplicatePersonId
    );
    const nextGraph = mergePersons(
      loaded.graph,
      action.canonicalPersonId,
      action.duplicatePersonId
    );
    const mergedSubIds = loaded.submissions
      .filter(
        (s) =>
          (s.status === "waiting_bridge" || s.status === "needs_review") &&
          s.clusterPersonIds.includes(action.duplicatePersonId)
      )
      .map((s) => s.id);

    await db!.transaction(async (tx) => {
      await syncGraphInTx(tx, treeId, loaded.graph, nextGraph);
      const ops: Promise<unknown>[] = [
        tx.insert(auditLogs).values({
          treeId,
          actorRole: "admin",
          action: "merge_persons",
          snapshotJson: {
            canonicalPersonId: action.canonicalPersonId,
            duplicatePersonId: action.duplicatePersonId,
            previousGraph: {
              rootPersonId: loaded.graph.rootPersonId,
              persons: loaded.graph.persons,
              unions: loaded.graph.unions,
              layoutOverrides: loaded.graph.layoutOverrides ?? { nodes: {}, edges: {} },
            },
          },
        }),
      ];
      if (mergedSubIds.length > 0) {
        ops.push(
          tx
            .update(submissions)
            .set({ status: "approved" })
            .where(inArray(submissions.id, mergedSubIds))
        );
      }
      if (loaded.graph.rootPersonId !== nextGraph.rootPersonId) {
        ops.push(
          tx
            .update(trees)
            .set({ rootPersonId: nextGraph.rootPersonId })
            .where(eq(trees.id, treeId))
        );
      }
      await Promise.all(ops);
    });

    if (
      duplicatePerson?.photoUrl &&
      !nextGraph.persons.some((p) => p.photoUrl === duplicatePerson.photoUrl)
    ) {
      await removeStoredAvatars([duplicatePerson.photoUrl]);
    }
    return;
  }

  if (action.action === "clear_person") {
    const nextGraph = clearPersonContent(loaded.graph, action.personId);

    await db!.transaction(async (tx) => {
      await syncGraphInTx(tx, treeId, loaded.graph, nextGraph);
      await tx.insert(auditLogs).values({
        treeId,
        actorRole: "admin",
        action: "clear_person",
        snapshotJson: {
          clearedPersonId: action.personId,
          previousGraph: {
            rootPersonId: loaded.graph.rootPersonId,
            persons: loaded.graph.persons,
            unions: loaded.graph.unions,
            layoutOverrides: loaded.graph.layoutOverrides ?? { nodes: {}, edges: {} },
          },
        },
      });
    });

    return;
  }

  if (action.action === "delete_person") {
    const nextGraph = deletePerson(loaded.graph, action.personId, {
      cascadeDependents: action.mode === "cascade",
    });
    const survivingIds = new Set(nextGraph.persons.map((p) => p.id));
    const removedPersons = loaded.graph.persons.filter((p) => !survivingIds.has(p.id));
    const deadSubIds = loaded.submissions
      .filter(
        (s) =>
          s.status !== "rejected" &&
          s.clusterPersonIds.length > 0 &&
          !s.clusterPersonIds.some((id) => survivingIds.has(id))
      )
      .map((s) => s.id);

    await db!.transaction(async (tx) => {
      await syncGraphInTx(tx, treeId, loaded.graph, nextGraph);
      const ops: Promise<unknown>[] = [
        tx.insert(auditLogs).values({
          treeId,
          actorRole: "admin",
          action: "delete_person",
          snapshotJson: {
            mode: action.mode,
            deletedCount: removedPersons.length,
            deletedIds: removedPersons.map((p) => p.id),
            previousGraph: {
              rootPersonId: loaded.graph.rootPersonId,
              persons: loaded.graph.persons,
              unions: loaded.graph.unions,
              layoutOverrides: loaded.graph.layoutOverrides ?? { nodes: {}, edges: {} },
            },
          },
        }),
      ];
      if (loaded.graph.rootPersonId !== nextGraph.rootPersonId) {
        ops.push(
          tx
            .update(trees)
            .set({ rootPersonId: nextGraph.rootPersonId })
            .where(eq(trees.id, treeId))
        );
      }
      if (deadSubIds.length > 0) {
        ops.push(
          tx
            .update(submissions)
            .set({ status: "rejected" })
            .where(inArray(submissions.id, deadSubIds))
        );
      }
      await Promise.all(ops);
    });

    await removeStoredAvatars(removedPersons.map((p) => p.photoUrl));
    return;
  }

  if (action.action === "save_layout_overrides") {
    await db!
      .update(trees)
      .set({ layoutOverrides: action.layoutOverrides })
      .where(eq(trees.id, treeId));
    return;
  }

  if (action.action === "reset_layout_overrides") {
    await db!
      .update(trees)
      .set({ layoutOverrides: { nodes: {}, edges: {} } })
      .where(eq(trees.id, treeId));
    return;
  }

  if (action.action === "set_root_person") {
    if (!loaded.graph.persons.some((p) => p.id === action.rootPersonId)) {
      throw new Error("Root person not found in this tree.");
    }
    await db!.transaction(async (tx) => {
      await tx
        .update(trees)
        .set({ rootPersonId: action.rootPersonId })
        .where(eq(trees.id, treeId));
      await tx.insert(auditLogs).values({
        treeId,
        actorRole: "admin",
        action: "set_root_person",
        snapshotJson: { rootPersonId: action.rootPersonId },
      });
    });
    return;
  }

  if (action.action === "restore_snapshot") {
    const [logRow] = await db!
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.id, action.auditLogId), eq(auditLogs.treeId, treeId)))
      .limit(1);
    if (!logRow) throw new Error("History entry not found.");
    const snap = (logRow.snapshotJson ?? {}) as {
      previousGraph?: {
        rootPersonId?: string | null;
        persons?: PersonNode[];
        unions?: UnionNode[];
        layoutOverrides?: GraphState["layoutOverrides"];
      };
    };
    const prev = snap.previousGraph;
    if (!prev || !Array.isArray(prev.persons) || !Array.isArray(prev.unions)) {
      throw new Error("This history entry does not contain a restorable snapshot.");
    }
    const restoredGraph: GraphState = {
      ...loaded.graph,
      rootPersonId: prev.rootPersonId ?? null,
      persons: prev.persons,
      unions: prev.unions,
      layoutOverrides: prev.layoutOverrides ?? { nodes: {}, edges: {} },
    };

    await db!.transaction(async (tx) => {
      await syncGraphInTx(tx, treeId, loaded.graph, restoredGraph);
      await tx
        .update(trees)
        .set({
          rootPersonId: restoredGraph.rootPersonId,
          layoutOverrides: restoredGraph.layoutOverrides,
        })
        .where(eq(trees.id, treeId));
      await tx.insert(auditLogs).values({
        treeId,
        actorRole: "admin",
        action: "restore_snapshot",
        snapshotJson: {
          restoredFromAuditLogId: logRow.id,
          restoredAction: logRow.action,
          previousGraph: {
            rootPersonId: loaded.graph.rootPersonId,
            persons: loaded.graph.persons,
            unions: loaded.graph.unions,
            layoutOverrides: loaded.graph.layoutOverrides ?? { nodes: {}, edges: {} },
          },
        },
      });
    });
  }
}

export interface AuditLogEntry {
  id: string;
  actorRole: string;
  action: string;
  createdAt: string;
  canRestore: boolean;
  summary: string;
}

export async function listTreeAuditLogs(
  treeId: string,
  limit = 40
): Promise<AuditLogEntry[]> {
  const db = getDb();
  if (!db) return [];
  const rows = await db
    .select()
    .from(auditLogs)
    .where(eq(auditLogs.treeId, treeId))
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit);

  const labelMap: Record<string, string> = {
    create_tree: "Created family tree",
    submit_branch: "Submitted a family branch",
    quick_add: "Added a relative node",
    approve_merge: "Approved duplicate merge",
    link_persons: "Connected two relatives",
    unlink_persons: "Unlinked a relationship",
    reassign_child_union: "Moved child to another union",
    update_union: "Updated union details",
    merge_persons: "Merged two profiles",
    clear_person: "Cleared node content",
    delete_person: "Deleted node(s)",
    rotate_link: "Rotated an invite link",
    revoke_link: "Revoked an invite link",
    rename_tree: "Renamed family tree",
    set_root_person: "Changed root person",
    restore_snapshot: "Restored previous snapshot",
  };

  return rows.map((r) => {
    const snap = (r.snapshotJson ?? {}) as Record<string, unknown>;
    const canRestore = Boolean(
      snap.previousGraph &&
        typeof snap.previousGraph === "object" &&
        Array.isArray((snap.previousGraph as { persons?: unknown[] }).persons)
    );
    let summary = labelMap[r.action] ?? r.action.replaceAll("_", " ");
    if (r.action === "delete_person" && typeof snap.deletedCount === "number") {
      summary = `Deleted ${snap.deletedCount} node(s)`;
    }
    if (r.action === "rename_tree" && typeof snap.title === "string") {
      summary = `Renamed tree to "${snap.title}"`;
    }
    if ((r.action === "rotate_link" || r.action === "revoke_link") && typeof snap.role === "string") {
      summary = `${labelMap[r.action]} (${snap.role})`;
    }
    return {
      id: r.id,
      actorRole: r.actorRole,
      action: r.action,
      createdAt: r.createdAt.toISOString(),
      canRestore,
      summary,
    };
  });
}

async function removeStoredAvatars(
  photoUrls: Array<string | null | undefined>
): Promise<void> {
  const paths = photoUrls
    .map((url) => url?.match(/\/api\/uploads\/photo\/([0-9a-f-]{36}\.webp)$/i)?.[1])
    .filter((file): file is string => Boolean(file))
    .map((file) => `avatars/${file}`);
  if (paths.length === 0) return;

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    for (const filePath of paths) {
      const base = path.basename(filePath);
      const localPath = path.join(process.cwd(), "data", "uploads", base);
      try {
        if (fs.existsSync(localPath)) fs.unlinkSync(localPath);
      } catch {
        // Ignore cleanup failure
      }
    }
    return;
  }
  const bucket = process.env.SUPABASE_STORAGE_BUCKET || "tree-photos";
  await supabase.storage.from(bucket).remove(paths).catch(() => {});
}


// ---------------------------------------------------------------------------
// Direct-on-Node Quick Add & Placeholder Editing
// ---------------------------------------------------------------------------

export async function quickAddNode(
  treeId: string,
  actorRole: InviteRole,
  input: QuickAddNodeInput
): Promise<{ personId: string; displayName: string }> {
  const resolved = resolvePersonName(input.displayName, input.isUnknownName);
  const newId = newUuid();

  const buildUpdatedGraph = (current: GraphState): GraphState => {
    if (!current.persons.some((p) => p.id === input.anchorPersonId)) {
      throw new Error("Target node was not found in this tree.");
    }
    const withPerson: GraphState = {
      ...current,
      persons: [
        ...current.persons,
        {
          id: newId,
          treeId,
          displayName: resolved.displayName,
          birthYear: deriveBirthYear(input.birthYear, input.birthDate),
          birthDate: input.birthDate ?? null,
          gender: input.gender,
          bio: input.bio ?? null,
          photoUrl: input.photoUrl ?? null,
          isLiving: input.isLiving,
          isPlaceholder: resolved.isPlaceholder,
        },
      ],
      unions: current.unions.map((u) => ({
        ...u,
        partnerIds: [...u.partnerIds],
        childIds: [...u.childIds],
      })),
    };

    return connectRelation(withPerson, newId, input.anchorPersonId, input.relation, {
      sharedParentId: input.sharedParentId,
      targetUnionId: input.targetUnionId,
    });
  };

  const db = getDb();
  if (!db) {
    const store = readLocalStore();
    const record = store.trees[treeId];
    if (!record) throw new Error("Tree not found");
    record.graph = buildUpdatedGraph(record.graph);
    writeLocalStore(store);
    const createdPerson = record.graph.persons.find((p) => p.id === newId);
    const computedLabel = createdPerson
      ? resolveDisplayTitle(record.graph, createdPerson)
      : resolved.displayName;
    return { personId: newId, displayName: computedLabel };
  }

  const loaded = await loadPostgresGraph(treeId);
  if (!loaded) throw new Error("Tree not found");
  const nextGraph = buildUpdatedGraph(loaded.graph);

  await db.transaction(async (tx) => {
    await syncGraphInTx(tx, treeId, loaded.graph, nextGraph);
    await tx.insert(auditLogs).values({
      treeId,
      actorRole,
      action: "quick_add_node",
      snapshotJson: {
        newId,
        anchorPersonId: input.anchorPersonId,
        relation: input.relation,
        isPlaceholder: resolved.isPlaceholder,
      },
    });
  });

  const createdPerson = nextGraph.persons.find((p) => p.id === newId);
  const computedLabel = createdPerson
    ? resolveDisplayTitle(nextGraph, createdPerson)
    : resolved.displayName;
  return { personId: newId, displayName: computedLabel };
}

export async function updatePersonDetails(
  treeId: string,
  actorRole: InviteRole,
  input: UpdatePersonInput
): Promise<void> {
  const db = getDb();
  if (!db) {
    const store = readLocalStore();
    const record = store.trees[treeId];
    if (!record) throw new Error("Tree not found");
    const target = record.graph.persons.find((p) => p.id === input.personId);
    if (!target) throw new Error("Person not found");
    if (actorRole !== "admin" && target.isLocked) {
      throw new Error("This node is locked by the tree creator.");
    }
    if (actorRole !== "admin" && !target.isPlaceholder) {
      throw new Error("Only the tree creator can edit non-placeholder profiles.");
    }
    const trimmedName = input.displayName.trim();
    const isBlank = trimmedName.length === 0;
    target.displayName = trimmedName;
    target.isPlaceholder = isBlank ? true : input.isPlaceholder ?? false;
    if (actorRole === "admin" && input.isLocked !== undefined) {
      target.isLocked = input.isLocked;
    }
    if (input.birthDate !== undefined) target.birthDate = input.birthDate;
    if (input.birthYear !== undefined || input.birthDate !== undefined) {
      target.birthYear = deriveBirthYear(input.birthYear, input.birthDate ?? target.birthDate);
    }
    if (input.deathDate !== undefined) target.deathDate = input.deathDate;
    if (input.deathYear !== undefined || input.deathDate !== undefined) {
      target.deathYear = deriveBirthYear(input.deathYear, input.deathDate ?? target.deathDate);
    }
    if (input.gender !== undefined) target.gender = input.gender;
    if (input.bio !== undefined) target.bio = input.bio;
    if (input.photoUrl !== undefined) target.photoUrl = input.photoUrl;
    if (input.isLiving !== undefined) target.isLiving = input.isLiving;
    if (target.isLiving) {
      target.deathDate = null;
      target.deathYear = null;
    }
    target.lastEditedByRole = actorRole;
    writeLocalStore(store);
    return;
  }

  const [existing] = await db
    .select()
    .from(persons)
    .where(and(eq(persons.id, input.personId), eq(persons.treeId, treeId)))
    .limit(1);
  if (!existing) throw new Error("Person not found");
  if (actorRole !== "admin" && existing.isLocked) {
    throw new Error("This node is locked by the tree creator.");
  }
  if (actorRole !== "admin" && !existing.isPlaceholder) {
    throw new Error("Only the tree creator can edit non-placeholder profiles.");
  }

  const nextBirthDate =
    input.birthDate !== undefined ? input.birthDate : existing.birthDate;
  const nextBirthYear =
    input.birthYear !== undefined || input.birthDate !== undefined
      ? deriveBirthYear(input.birthYear, nextBirthDate)
      : existing.birthYear;
  const nextIsLiving = input.isLiving ?? existing.isLiving;
  const nextDeathDate = nextIsLiving
    ? null
    : input.deathDate !== undefined
      ? input.deathDate
      : existing.deathDate;
  const nextDeathYear = nextIsLiving
    ? null
    : input.deathYear !== undefined || input.deathDate !== undefined
      ? deriveBirthYear(input.deathYear, nextDeathDate)
      : existing.deathYear;

  const trimmedName = input.displayName.trim();
  const isBlank = trimmedName.length === 0;

  await db
    .update(persons)
    .set({
      displayName: trimmedName,
      isPlaceholder: isBlank ? true : input.isPlaceholder ?? false,
      isLocked:
        actorRole === "admin" && input.isLocked !== undefined
          ? input.isLocked
          : existing.isLocked,
      birthDate: nextBirthDate,
      birthYear: nextBirthYear,
      deathDate: nextDeathDate,
      deathYear: nextDeathYear,
      gender: input.gender ?? existing.gender,
      bio: input.bio !== undefined ? input.bio : existing.bio,
      photoUrl: input.photoUrl !== undefined ? input.photoUrl : existing.photoUrl,
      isLiving: nextIsLiving,
      lastEditedByRole: actorRole,
    })
    .where(and(eq(persons.id, input.personId), eq(persons.treeId, treeId)));
}

// ---------------------------------------------------------------------------
// Creator Accounts & Link Recovery Vault
// ---------------------------------------------------------------------------

function extractTokenFromLinkOrRaw(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/\/t\/([A-Za-z0-9_-]+)/);
  return match ? match[1] : trimmed;
}

export async function claimTreeForAccount(
  accountId: string,
  adminTokenOrUrl: string
): Promise<{ treeId: string; title: string; legacyMissingShareLinks?: boolean }> {
  const adminToken = extractTokenFromLinkOrRaw(adminTokenOrUrl);
  const resolved = await resolveInviteToken(adminToken);
  if (!resolved || resolved.role !== "admin") {
    throw new Error("Please enter a valid Admin link or token for this tree.");
  }

  const db = getDb();
  if (!db) {
    const store = readLocalStore();
    const record = store.trees[resolved.treeId];
    if (!record) throw new Error("Tree not found");
    record.ownerAccountId = accountId;
    const legacyMissingShareLinks = !record.encryptedTokens;
    if (!record.encryptedTokens) {
      record.encryptedTokens = encryptTreeTokens({
        admin: adminToken,
        contributor: "",
        viewer: "",
      });
    }
    writeLocalStore(store);
    return {
      treeId: resolved.treeId,
      title: record.graph.title,
      legacyMissingShareLinks,
    };
  }

  const [treeRow] = await db
    .select()
    .from(trees)
    .where(eq(trees.id, resolved.treeId))
    .limit(1);
  if (!treeRow) throw new Error("Tree not found");
  if (treeRow.ownerAccountId && treeRow.ownerAccountId !== accountId) {
    throw new Error("This tree is already linked to another creator account.");
  }

  // Never silently mint duplicate contributor/viewer links for legacy trees
  // (existing shared links stay active; admins can explicitly rotate links later).
  const legacyMissingShareLinks = !treeRow.encryptedTokens;
  const nextEncrypted =
    treeRow.encryptedTokens ??
    encryptTreeTokens({
      admin: adminToken,
      contributor: "",
      viewer: "",
    });

  await db
    .update(trees)
    .set({ ownerAccountId: accountId, encryptedTokens: nextEncrypted })
    .where(eq(trees.id, treeRow.id));

  return {
    treeId: treeRow.id,
    title: treeRow.title,
    legacyMissingShareLinks,
  };
}

export async function registerCreatorAccount(
  emailRaw: string,
  password: string,
  displayName: string,
  claimAdminToken?: string
): Promise<SessionUser> {
  const email = emailRaw.trim().toLowerCase();
  const pwHash = hashPassword(password);
  const db = getDb();

  let user: SessionUser;
  if (!db) {
    const store = readLocalStore();
    store.accounts = store.accounts ?? {};
    const dup = Object.values(store.accounts).find((a) => a.email === email);
    if (dup) throw new Error("An account with this email already exists.");
    const id = newUuid();
    store.accounts[id] = {
      id,
      email,
      displayName: displayName.trim(),
      passwordHash: pwHash,
      createdAt: new Date().toISOString(),
    };
    writeLocalStore(store);
    user = { accountId: id, email, displayName: displayName.trim() };
  } else {
    const existing = await db
      .select({ id: creatorAccounts.id })
      .from(creatorAccounts)
      .where(eq(creatorAccounts.email, email))
      .limit(1);
    if (existing.length > 0) {
      throw new Error("An account with this email already exists.");
    }
    const [row] = await db
      .insert(creatorAccounts)
      .values({
        email,
        displayName: displayName.trim(),
        passwordHash: pwHash,
      })
      .returning();
    user = {
      accountId: row.id,
      email: row.email,
      displayName: row.displayName,
    };
  }

  if (claimAdminToken?.trim()) {
    await claimTreeForAccount(user.accountId, claimAdminToken).catch(() => {});
  }
  return user;
}

export async function loginCreatorAccount(
  emailRaw: string,
  password: string,
  claimAdminToken?: string
): Promise<SessionUser> {
  const email = emailRaw.trim().toLowerCase();
  const db = getDb();

  let user: SessionUser | null = null;
  if (!db) {
    const store = readLocalStore();
    const acc = Object.values(store.accounts ?? {}).find((a) => a.email === email);
    if (!acc || !verifyPassword(password, acc.passwordHash)) {
      throw new Error("Invalid email or password.");
    }
    user = {
      accountId: acc.id,
      email: acc.email,
      displayName: acc.displayName,
    };
  } else {
    const [acc] = await db
      .select()
      .from(creatorAccounts)
      .where(eq(creatorAccounts.email, email))
      .limit(1);
    if (!acc || !verifyPassword(password, acc.passwordHash)) {
      throw new Error("Invalid email or password.");
    }
    user = {
      accountId: acc.id,
      email: acc.email,
      displayName: acc.displayName,
    };
  }

  if (claimAdminToken?.trim()) {
    await claimTreeForAccount(user.accountId, claimAdminToken).catch(() => {});
  }
  return user;
}

export async function listAccountTrees(
  accountId: string
): Promise<AccountTreeSummary[]> {
  const db = getDb();
  if (!db) {
    const store = readLocalStore();
    return Object.values(store.trees)
      .filter((t) => t.ownerAccountId === accountId)
      .map((t) => ({
        treeId: t.graph.treeId,
        title: t.graph.title,
        memberCount: t.graph.persons.length,
        createdAt: t.createdAt ?? new Date().toISOString(),
        tokens: decryptTreeTokens(t.encryptedTokens),
      }));
  }

  const ownedTrees = await db
    .select()
    .from(trees)
    .where(eq(trees.ownerAccountId, accountId))
    .orderBy(desc(trees.createdAt));

  if (ownedTrees.length === 0) return [];

  const treeIds = ownedTrees.map((t) => t.id);
  const personCounts = await db
    .select({ treeId: persons.treeId })
    .from(persons)
    .where(inArray(persons.treeId, treeIds));

  const countMap = new Map<string, number>();
  for (const row of personCounts) {
    countMap.set(row.treeId, (countMap.get(row.treeId) ?? 0) + 1);
  }

  return ownedTrees.map((t) => ({
    treeId: t.id,
    title: t.title,
    memberCount: countMap.get(t.id) ?? 0,
    createdAt: t.createdAt.toISOString(),
    tokens: decryptTreeTokens(t.encryptedTokens),
  }));
}

export async function getPhotoOwnerInfo(
  filename: string
): Promise<{ treeId: string; ownerAccountId: string | null } | null> {
  const targetUrl = `/api/uploads/photo/${filename}`;
  const db = getDb();
  if (!db) {
    const store = readLocalStore();
    for (const record of Object.values(store.trees)) {
      if (record.graph.persons.some((p) => p.photoUrl === targetUrl)) {
        return {
          treeId: record.graph.treeId,
          ownerAccountId: record.ownerAccountId ?? null,
        };
      }
    }
    return null;
  }

  const [row] = await db
    .select({
      treeId: persons.treeId,
      ownerAccountId: trees.ownerAccountId,
    })
    .from(persons)
    .innerJoin(trees, eq(trees.id, persons.treeId))
    .where(eq(persons.photoUrl, targetUrl))
    .limit(1);

  if (!row) return null;
  return { treeId: row.treeId, ownerAccountId: row.ownerAccountId ?? null };
}

// ---------------------------------------------------------------------------
// Phase 5 — Link Rotation/Revocation, Tree Lifecycle & Auth Recovery
// ---------------------------------------------------------------------------

function evictTreeTokenCache(treeId: string) {
  for (const [hash, entry] of tokenCache.entries()) {
    if (entry.treeId === treeId) {
      tokenCache.delete(hash);
    }
  }
}

export async function rotateTreeInviteLink(
  treeId: string,
  role: InviteRole,
  ownerAccountId?: string | null
): Promise<TreeTokenSet> {
  const newToken = generateCapabilityToken();
  const newHash = hashCapabilityToken(newToken);
  const db = getDb();

  if (!db) {
    const store = readLocalStore();
    const record = store.trees[treeId];
    if (!record) throw new Error("Tree not found");
    if (ownerAccountId && record.ownerAccountId !== ownerAccountId) {
      throw new Error("You do not own this tree.");
    }
    for (const t of record.tokens) {
      if (t.role === role && !t.revokedAt) {
        t.revokedAt = new Date().toISOString();
      }
    }
    record.tokens.push({ tokenHash: newHash, role, revokedAt: null });
    const prev = decryptTreeTokens(record.encryptedTokens) ?? {
      admin: "",
      contributor: "",
      viewer: "",
    };
    const next: TreeTokenSet = { ...prev, [role]: newToken };
    record.encryptedTokens = encryptTreeTokens(next);
    writeLocalStore(store);
    evictTreeTokenCache(treeId);
    return next;
  }

  const [treeRow] = await db
    .select()
    .from(trees)
    .where(eq(trees.id, treeId))
    .limit(1);
  if (!treeRow) throw new Error("Tree not found");
  if (ownerAccountId && treeRow.ownerAccountId !== ownerAccountId) {
    throw new Error("You do not own this tree.");
  }

  const prev = decryptTreeTokens(treeRow.encryptedTokens) ?? {
    admin: "",
    contributor: "",
    viewer: "",
  };
  const next: TreeTokenSet = { ...prev, [role]: newToken };

  await db.transaction(async (tx) => {
    await tx
      .update(inviteLinks)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(inviteLinks.treeId, treeId),
          eq(inviteLinks.role, role),
          isNull(inviteLinks.revokedAt)
        )
      );
    await tx.insert(inviteLinks).values({
      treeId,
      tokenHash: newHash,
      role,
    });
    await tx
      .update(trees)
      .set({ encryptedTokens: encryptTreeTokens(next) })
      .where(eq(trees.id, treeId));
    await tx.insert(auditLogs).values({
      treeId,
      actorRole: "admin",
      action: "rotate_link",
      snapshotJson: { role },
    });
  });

  evictTreeTokenCache(treeId);
  return next;
}

export async function revokeTreeInviteLink(
  treeId: string,
  role: "contributor" | "viewer",
  ownerAccountId?: string | null
): Promise<TreeTokenSet> {
  const db = getDb();
  if (!db) {
    const store = readLocalStore();
    const record = store.trees[treeId];
    if (!record) throw new Error("Tree not found");
    if (ownerAccountId && record.ownerAccountId !== ownerAccountId) {
      throw new Error("You do not own this tree.");
    }
    for (const t of record.tokens) {
      if (t.role === role && !t.revokedAt) {
        t.revokedAt = new Date().toISOString();
      }
    }
    const prev = decryptTreeTokens(record.encryptedTokens) ?? {
      admin: "",
      contributor: "",
      viewer: "",
    };
    const next: TreeTokenSet = { ...prev, [role]: "" };
    record.encryptedTokens = encryptTreeTokens(next);
    writeLocalStore(store);
    evictTreeTokenCache(treeId);
    return next;
  }

  const [treeRow] = await db
    .select()
    .from(trees)
    .where(eq(trees.id, treeId))
    .limit(1);
  if (!treeRow) throw new Error("Tree not found");
  if (ownerAccountId && treeRow.ownerAccountId !== ownerAccountId) {
    throw new Error("You do not own this tree.");
  }

  const prev = decryptTreeTokens(treeRow.encryptedTokens) ?? {
    admin: "",
    contributor: "",
    viewer: "",
  };
  const next: TreeTokenSet = { ...prev, [role]: "" };

  await db.transaction(async (tx) => {
    await tx
      .update(inviteLinks)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(inviteLinks.treeId, treeId),
          eq(inviteLinks.role, role),
          isNull(inviteLinks.revokedAt)
        )
      );
    await tx
      .update(trees)
      .set({ encryptedTokens: encryptTreeTokens(next) })
      .where(eq(trees.id, treeId));
    await tx.insert(auditLogs).values({
      treeId,
      actorRole: "admin",
      action: "revoke_link",
      snapshotJson: { role },
    });
  });

  evictTreeTokenCache(treeId);
  return next;
}

export async function renameOwnedTree(
  treeId: string,
  ownerAccountId: string,
  title: string
): Promise<void> {
  const cleanTitle = title.trim();
  if (cleanTitle.length < 2) throw new Error("Tree name must be at least 2 characters.");
  const db = getDb();
  if (!db) {
    const store = readLocalStore();
    const record = store.trees[treeId];
    if (!record || record.ownerAccountId !== ownerAccountId) {
      throw new Error("Tree not found or unauthorized.");
    }
    record.graph.title = cleanTitle;
    writeLocalStore(store);
    return;
  }

  const [row] = await db
    .select({ id: trees.id, ownerAccountId: trees.ownerAccountId })
    .from(trees)
    .where(eq(trees.id, treeId))
    .limit(1);
  if (!row || row.ownerAccountId !== ownerAccountId) {
    throw new Error("Tree not found or unauthorized.");
  }

  await db.transaction(async (tx) => {
    await tx.update(trees).set({ title: cleanTitle }).where(eq(trees.id, treeId));
    await tx.insert(auditLogs).values({
      treeId,
      actorRole: "admin",
      action: "rename_tree",
      snapshotJson: { title: cleanTitle },
    });
  });
}

export async function setOwnedTreeRootPerson(
  treeId: string,
  ownerAccountId: string,
  rootPersonId: string
): Promise<void> {
  const db = getDb();
  if (!db) {
    const store = readLocalStore();
    const record = store.trees[treeId];
    if (!record || record.ownerAccountId !== ownerAccountId) {
      throw new Error("Tree not found or unauthorized.");
    }
    if (!record.graph.persons.some((p) => p.id === rootPersonId)) {
      throw new Error("Selected root person not found in this tree.");
    }
    record.graph.rootPersonId = rootPersonId;
    writeLocalStore(store);
    return;
  }

  const [row] = await db
    .select({ id: trees.id, ownerAccountId: trees.ownerAccountId })
    .from(trees)
    .where(eq(trees.id, treeId))
    .limit(1);
  if (!row || row.ownerAccountId !== ownerAccountId) {
    throw new Error("Tree not found or unauthorized.");
  }

  const [personRow] = await db
    .select({ id: persons.id })
    .from(persons)
    .where(and(eq(persons.id, rootPersonId), eq(persons.treeId, treeId)))
    .limit(1);
  if (!personRow) {
    throw new Error("Selected root person not found in this tree.");
  }

  await db.update(trees).set({ rootPersonId }).where(eq(trees.id, treeId));
}

export async function deleteOwnedTree(
  treeId: string,
  ownerAccountId: string,
  confirmTitle: string
): Promise<void> {
  const db = getDb();
  if (!db) {
    const store = readLocalStore();
    const record = store.trees[treeId];
    if (!record || record.ownerAccountId !== ownerAccountId) {
      throw new Error("Tree not found or unauthorized.");
    }
    if (record.graph.title.trim() !== confirmTitle.trim()) {
      throw new Error("Confirmation name does not match the tree title.");
    }
    await removeStoredAvatars(record.graph.persons.map((p) => p.photoUrl));
    delete store.trees[treeId];
    writeLocalStore(store);
    evictTreeTokenCache(treeId);
    return;
  }

  const [row] = await db
    .select({ id: trees.id, title: trees.title, ownerAccountId: trees.ownerAccountId })
    .from(trees)
    .where(eq(trees.id, treeId))
    .limit(1);
  if (!row || row.ownerAccountId !== ownerAccountId) {
    throw new Error("Tree not found or unauthorized.");
  }
  if (row.title.trim() !== confirmTitle.trim()) {
    throw new Error("Confirmation name does not match the tree title.");
  }

  const avatarRows = await db
    .select({ photoUrl: persons.photoUrl })
    .from(persons)
    .where(eq(persons.treeId, treeId));
  await removeStoredAvatars(avatarRows.map((r) => r.photoUrl));

  await db.delete(trees).where(eq(trees.id, treeId));
  evictTreeTokenCache(treeId);
}

export async function getAccountVerificationStatus(
  accountId: string
): Promise<{ emailVerified: boolean }> {
  const db = getDb();
  if (!db) {
    const store = readLocalStore();
    const acc = store.accounts?.[accountId];
    return { emailVerified: Boolean(acc?.emailVerifiedAt) };
  }
  const [row] = await db
    .select({ emailVerifiedAt: creatorAccounts.emailVerifiedAt })
    .from(creatorAccounts)
    .where(eq(creatorAccounts.id, accountId))
    .limit(1);
  return { emailVerified: Boolean(row?.emailVerifiedAt) };
}

export async function requestPasswordReset(
  emailRaw: string,
  baseUrl: string
): Promise<{ delivered: boolean; provider: "resend" | "none" }> {
  const email = emailRaw.trim().toLowerCase();
  const rawToken = generateCapabilityToken();
  const tokenHash = hashCapabilityToken(rawToken);
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

  const db = getDb();
  let found = false;
  if (!db) {
    const store = readLocalStore();
    const acc = Object.values(store.accounts ?? {}).find((a) => a.email === email);
    if (acc) {
      acc.resetTokenHash = tokenHash;
      acc.resetTokenExpiresAt = expiresAt.toISOString();
      writeLocalStore(store);
      found = true;
    }
  } else {
    const [acc] = await db
      .select({ id: creatorAccounts.id })
      .from(creatorAccounts)
      .where(eq(creatorAccounts.email, email))
      .limit(1);
    if (acc) {
      await db
        .update(creatorAccounts)
        .set({ resetTokenHash: tokenHash, resetTokenExpiresAt: expiresAt })
        .where(eq(creatorAccounts.id, acc.id));
      found = true;
    }
  }

  if (!found) {
    return { delivered: false, provider: "none" };
  }

  const resetUrl = `${baseUrl.replace(/\/$/, "")}/dashboard?reset=${encodeURIComponent(rawToken)}`;
  return sendTransactionalEmail({
    to: email,
    subject: "Reset your KinWeave Creator Account password",
    text: `Use this link within 1 hour to reset your password:\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
    html: `<p>Use the link below within 1 hour to reset your KinWeave Creator Account password:</p><p><a href="${resetUrl}">Reset Password</a></p><p>If you did not request this, you can safely ignore this email.</p>`,
  });
}

export async function resetPasswordWithToken(
  rawToken: string,
  newPassword: string
): Promise<void> {
  const tokenHash = hashCapabilityToken(rawToken);
  const newHash = hashPassword(newPassword);
  const now = Date.now();
  const db = getDb();

  if (!db) {
    const store = readLocalStore();
    const acc = Object.values(store.accounts ?? {}).find(
      (a) => a.resetTokenHash === tokenHash
    );
    if (!acc || !acc.resetTokenExpiresAt) {
      throw new Error("Invalid or expired password reset link.");
    }
    if (new Date(acc.resetTokenExpiresAt).getTime() < now) {
      throw new Error("Password reset link has expired. Please request a new one.");
    }
    acc.passwordHash = newHash;
    acc.resetTokenHash = null;
    acc.resetTokenExpiresAt = null;
    writeLocalStore(store);
    return;
  }

  const [acc] = await db
    .select()
    .from(creatorAccounts)
    .where(eq(creatorAccounts.resetTokenHash, tokenHash))
    .limit(1);
  if (!acc || !acc.resetTokenExpiresAt) {
    throw new Error("Invalid or expired password reset link.");
  }
  if (acc.resetTokenExpiresAt.getTime() < now) {
    throw new Error("Password reset link has expired. Please request a new one.");
  }

  await db
    .update(creatorAccounts)
    .set({
      passwordHash: newHash,
      resetTokenHash: null,
      resetTokenExpiresAt: null,
    })
    .where(eq(creatorAccounts.id, acc.id));
}

export async function requestEmailVerification(
  accountId: string,
  baseUrl: string
): Promise<{ delivered: boolean; provider: "resend" | "none" }> {
  const rawToken = generateCapabilityToken();
  const tokenHash = hashCapabilityToken(rawToken);
  const db = getDb();
  let email: string | null = null;

  if (!db) {
    const store = readLocalStore();
    const acc = store.accounts?.[accountId];
    if (!acc) throw new Error("Account not found.");
    acc.verificationTokenHash = tokenHash;
    email = acc.email;
    writeLocalStore(store);
  } else {
    const [acc] = await db
      .select({ email: creatorAccounts.email })
      .from(creatorAccounts)
      .where(eq(creatorAccounts.id, accountId))
      .limit(1);
    if (!acc) throw new Error("Account not found.");
    email = acc.email;
    await db
      .update(creatorAccounts)
      .set({ verificationTokenHash: tokenHash })
      .where(eq(creatorAccounts.id, accountId));
  }

  const verifyUrl = `${baseUrl.replace(/\/$/, "")}/dashboard?verify=${encodeURIComponent(rawToken)}`;
  return sendTransactionalEmail({
    to: email,
    subject: "Verify your KinWeave Creator Account email",
    text: `Confirm your email address for KinWeave:\n${verifyUrl}`,
    html: `<p>Confirm your email address for your KinWeave Creator Account:</p><p><a href="${verifyUrl}">Verify Email</a></p>`,
  });
}

export async function verifyEmailWithToken(rawToken: string): Promise<void> {
  const tokenHash = hashCapabilityToken(rawToken);
  const db = getDb();

  if (!db) {
    const store = readLocalStore();
    const acc = Object.values(store.accounts ?? {}).find(
      (a) => a.verificationTokenHash === tokenHash
    );
    if (!acc) throw new Error("Invalid or expired verification link.");
    acc.emailVerifiedAt = new Date().toISOString();
    acc.verificationTokenHash = null;
    writeLocalStore(store);
    return;
  }

  const [acc] = await db
    .select({ id: creatorAccounts.id })
    .from(creatorAccounts)
    .where(eq(creatorAccounts.verificationTokenHash, tokenHash))
    .limit(1);
  if (!acc) throw new Error("Invalid or expired verification link.");

  await db
    .update(creatorAccounts)
    .set({
      emailVerifiedAt: new Date(),
      verificationTokenHash: null,
    })
    .where(eq(creatorAccounts.id, acc.id));
}
