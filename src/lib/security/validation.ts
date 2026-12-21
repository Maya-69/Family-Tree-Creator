import { z } from "zod";

const currentYear = new Date().getFullYear() + 1;

const optionalBirthYearSchema = z
  .number()
  .int()
  .min(1000, "Birth year must be at least 1000")
  .max(currentYear, `Birth year cannot be after ${currentYear}`)
  .nullable()
  .optional();

const optionalBirthDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format")
  .nullable()
  .optional();

export const photoUrlSchema = z
  .string()
  .trim()
  .regex(
    /^\/api\/uploads\/photo\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/i,
    "Invalid photo URL"
  )
  .nullable()
  .optional();

export const genderSchema = z.enum(["female", "male", "nonbinary", "unspecified"]);

export const anchorRelationSchema = z.enum([
  "parent_of_anchor",
  "child_of_anchor",
  "sibling_of_anchor",
  "spouse_of_anchor",
]);

export const relativeRelationToSelfSchema = z.enum([
  "parent",
  "spouse",
  "sibling",
  "child",
]);

export const registerAccountSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(160),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .max(128),
  displayName: z.string().trim().min(1, "Name is required").max(80),
  claimAdminToken: z.string().trim().max(120).optional(),
});

export const loginAccountSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(160),
  password: z.string().min(1, "Password is required").max(128),
  claimAdminToken: z.string().trim().max(120).optional(),
});

export const claimTreeSchema = z.object({
  adminToken: z.string().trim().min(10, "Valid admin link/token is required").max(120),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(160),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(20, "Invalid reset token").max(200),
  newPassword: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .max(128),
});

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(20, "Invalid verification token").max(200),
});

export const dashboardTreeActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("rename"),
    title: z.string().trim().min(2, "Tree name must be at least 2 characters").max(80),
  }),
  z.object({
    action: z.literal("change_root"),
    rootPersonId: z.string().trim().min(1).max(80),
  }),
  z.object({
    action: z.literal("rotate_link"),
    role: z.enum(["admin", "contributor", "viewer"]),
  }),
  z.object({
    action: z.literal("revoke_link"),
    role: z.enum(["contributor", "viewer"]),
  }),
]);

export const deleteTreeConfirmSchema = z.object({
  confirmTitle: z.string().trim().min(1).max(80),
});

export const createTreeSchema = z.object({
  title: z.string().trim().min(2, "Family tree name is required").max(80),
  creatorName: z.string().trim().min(1, "Your name is required").max(80),
  creatorBirthYear: optionalBirthYearSchema,
  creatorBirthDate: optionalBirthDateSchema,
  creatorGender: genderSchema.default("unspecified"),
  creatorPhotoUrl: photoUrlSchema,
});

export const immediateRelativeInputSchema = z.object({
  tempId: z.string().trim().min(1).max(40),
  displayName: z.string().trim().max(80).default(""),
  isUnknownName: z.boolean().optional().default(false),
  relationToSelf: relativeRelationToSelfSchema,
  birthYear: optionalBirthYearSchema,
  birthDate: optionalBirthDateSchema,
  gender: genderSchema.default("unspecified"),
  bio: z.string().trim().max(280).nullable().optional(),
  photoUrl: photoUrlSchema,
  isLiving: z.boolean().default(true),
});

export const contributorSubmissionSchema = z.object({
  self: z.object({
    displayName: z.string().trim().max(80).default(""),
    isUnknownName: z.boolean().optional().default(false),
    birthYear: optionalBirthYearSchema,
    birthDate: optionalBirthDateSchema,
    gender: genderSchema.default("unspecified"),
    bio: z.string().trim().max(280).nullable().optional(),
    photoUrl: photoUrlSchema,
    isLiving: z.boolean().default(true),
  }),
  immediateRelatives: z.array(immediateRelativeInputSchema).max(20).default([]),
  anchor: z.object({
    mode: z.enum(["existing", "bridge", "unlinked"]).optional(),
    subjectTempId: z.string().trim().min(1).max(40).default("self"),
    relation: anchorRelationSchema.default("child_of_anchor"),
    existingPersonId: z.string().trim().min(1).max(80).nullable().optional(),
    sharedParentId: z.string().trim().min(1).max(80).nullable().optional(),
    targetUnionId: z.string().trim().min(1).max(80).nullable().optional(),
    anchorName: z.string().trim().max(80).nullable().optional(),
    anchorBirthYear: optionalBirthYearSchema,
  }),
});

export const quickAddNodeSchema = z.object({
  anchorPersonId: z.string().trim().min(1).max(80),
  relation: anchorRelationSchema,
  sharedParentId: z.string().trim().min(1).max(80).nullable().optional(),
  targetUnionId: z.string().trim().min(1).max(80).nullable().optional(),
  displayName: z.string().trim().max(80).default(""),
  isUnknownName: z.boolean().optional().default(false),
  birthYear: optionalBirthYearSchema,
  birthDate: optionalBirthDateSchema,
  gender: genderSchema.default("unspecified"),
  bio: z.string().trim().max(280).nullable().optional(),
  photoUrl: photoUrlSchema,
  isLiving: z.boolean().default(true),
});

export const unionTypeSchema = z.enum([
  "marriage",
  "partnership",
  "divorced",
  "separated",
  "unknown",
]);

export const updatePersonSchema = z.object({
  personId: z.string().trim().min(1).max(80),
  displayName: z.string().trim().max(80).default(""),
  isPlaceholder: z.boolean().optional(),
  isLocked: z.boolean().optional(),
  birthYear: optionalBirthYearSchema,
  birthDate: optionalBirthDateSchema,
  deathYear: optionalBirthYearSchema,
  deathDate: optionalBirthDateSchema,
  gender: genderSchema.optional(),
  bio: z.string().trim().max(280).nullable().optional(),
  photoUrl: photoUrlSchema,
  isLiving: z.boolean().optional(),
});

export const adminReviewActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("approve_merge"),
    submissionId: z.string().trim().min(1),
    targetPersonId: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal("keep_separate"),
    submissionId: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal("link_persons"),
    subjectPersonId: z.string().trim().min(1),
    anchorPersonId: z.string().trim().min(1),
    relation: anchorRelationSchema,
    sharedParentId: z.string().trim().min(1).nullable().optional(),
    targetUnionId: z.string().trim().min(1).nullable().optional(),
  }),
  z.object({
    action: z.literal("unlink_persons"),
    subjectPersonId: z.string().trim().min(1),
    otherPersonId: z.string().trim().min(1),
    kind: z.enum(["parent", "partner", "child"]),
  }),
  z.object({
    action: z.literal("reassign_child_union"),
    childPersonId: z.string().trim().min(1),
    parentPersonId: z.string().trim().min(1),
    targetUnionId: z.string().trim().min(1), // union id or "new_solo"
  }),
  z.object({
    action: z.literal("update_union"),
    unionId: z.string().trim().min(1),
    unionType: unionTypeSchema,
    startYear: optionalBirthYearSchema,
    endYear: optionalBirthYearSchema,
  }),
  z.object({
    action: z.literal("merge_persons"),
    canonicalPersonId: z.string().trim().min(1),
    duplicatePersonId: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal("clear_person"),
    personId: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal("delete_person"),
    personId: z.string().trim().min(1),
    mode: z.enum(["single", "cascade"]).default("single"),
  }),
  z.object({
    action: z.literal("save_layout_overrides"),
    layoutOverrides: z.object({
      nodes: z.record(
        z.string().min(1).max(80),
        z.object({
          x: z.number().finite().min(-50000).max(50000),
          y: z.number().finite().min(-50000).max(50000),
        })
      ),
      edges: z.record(
        z.string().min(1).max(160),
        z
          .array(
            z.object({
              x: z.number().finite().min(-50000).max(50000),
              y: z.number().finite().min(-50000).max(50000),
            })
          )
          .max(16)
      ),
    }),
  }),
  z.object({
    action: z.literal("reset_layout_overrides"),
  }),
  z.object({
    action: z.literal("set_root_person"),
    rootPersonId: z.string().trim().min(1).max(80),
  }),
  z.object({
    action: z.literal("restore_snapshot"),
    auditLogId: z.string().trim().min(1).max(80),
  }),
]);
