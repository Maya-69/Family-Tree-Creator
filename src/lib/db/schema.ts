import {
  boolean,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { TreeLayoutOverrides } from "@/lib/graph/types";

export const creatorAccounts = pgTable("creator_accounts", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  displayName: text("display_name").notNull(),
  passwordHash: text("password_hash").notNull(),
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  verificationTokenHash: text("verification_token_hash"),
  resetTokenHash: text("reset_token_hash"),
  resetTokenExpiresAt: timestamp("reset_token_expires_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const trees = pgTable("trees", {
  id: uuid("id").defaultRandom().primaryKey(),
  title: text("title").notNull(),
  rootPersonId: uuid("root_person_id"),
  ownerAccountId: uuid("owner_account_id").references(() => creatorAccounts.id, {
    onDelete: "set null",
  }),
  encryptedTokens: text("encrypted_tokens"),
  layoutOverrides: jsonb("layout_overrides")
    .$type<TreeLayoutOverrides>()
    .default({ nodes: {}, edges: {} })
    .notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const inviteLinks = pgTable("invite_links", {
  id: uuid("id").defaultRandom().primaryKey(),
  treeId: uuid("tree_id")
    .notNull()
    .references(() => trees.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  role: text("role").notNull(), // 'admin' | 'contributor' | 'viewer'
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const persons = pgTable("persons", {
  id: uuid("id").defaultRandom().primaryKey(),
  treeId: uuid("tree_id")
    .notNull()
    .references(() => trees.id, { onDelete: "cascade" }),
  displayName: text("display_name").notNull(),
  birthYear: integer("birth_year"),
  birthDate: text("birth_date"),
  gender: text("gender").default("unspecified").notNull(),
  bio: text("bio"),
  photoUrl: text("photo_url"),
  isLiving: boolean("is_living").default(true).notNull(),
  deathYear: integer("death_year"),
  deathDate: text("death_date"),
  isPlaceholder: boolean("is_placeholder").default(false).notNull(),
  isLocked: boolean("is_locked").default(false).notNull(),
  lastEditedByRole: text("last_edited_by_role"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const unions = pgTable("unions", {
  id: uuid("id").defaultRandom().primaryKey(),
  treeId: uuid("tree_id")
    .notNull()
    .references(() => trees.id, { onDelete: "cascade" }),
  unionType: text("union_type").default("unknown").notNull(), // 'marriage' | 'partnership' | 'divorced' | 'separated' | 'unknown'
  startYear: integer("start_year"),
  endYear: integer("end_year"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const unionPartners = pgTable(
  "union_partners",
  {
    unionId: uuid("union_id")
      .notNull()
      .references(() => unions.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => persons.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.unionId, table.personId] })]
);

export const unionChildren = pgTable(
  "union_children",
  {
    unionId: uuid("union_id")
      .notNull()
      .references(() => unions.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => persons.id, { onDelete: "cascade" }),
    birthOrder: integer("birth_order"),
  },
  (table) => [primaryKey({ columns: [table.unionId, table.personId] })]
);

export const submissions = pgTable("submissions", {
  id: uuid("id").defaultRandom().primaryKey(),
  treeId: uuid("tree_id")
    .notNull()
    .references(() => trees.id, { onDelete: "cascade" }),
  status: text("status").notNull(), // 'auto_linked' | 'waiting_bridge' | 'needs_review' | 'approved' | 'rejected'
  submittedByName: text("submitted_by_name").notNull(),
  anchorText: text("anchor_text"),
  anchorRelation: text("anchor_relation"),
  candidatePersonId: uuid("candidate_person_id"),
  matchScore: real("match_score"),
  clusterPersonIds: jsonb("cluster_person_ids").$type<string[]>().default([]).notNull(),
  payloadJson: jsonb("payload_json").$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  treeId: uuid("tree_id")
    .notNull()
    .references(() => trees.id, { onDelete: "cascade" }),
  actorRole: text("actor_role").notNull(),
  action: text("action").notNull(),
  snapshotJson: jsonb("snapshot_json").$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
