export type InviteRole = "admin" | "contributor" | "viewer";

export type GenderOption = "female" | "male" | "nonbinary" | "unspecified";

export type UnionType =
  | "marriage"
  | "partnership"
  | "divorced"
  | "separated"
  | "unknown";

export type SubmissionStatus =
  | "auto_linked"
  | "waiting_bridge"
  | "needs_review"
  | "approved"
  | "rejected";

export type AnchorRelationType =
  | "parent_of_anchor" // contributor/subject is parent of anchor
  | "child_of_anchor" // contributor/subject is child of anchor
  | "sibling_of_anchor" // shares parents with anchor
  | "spouse_of_anchor"; // partner/spouse of anchor

export interface PersonNode {
  id: string;
  treeId: string;
  displayName: string;
  birthYear: number | null;
  birthDate?: string | null;
  gender: GenderOption;
  bio: string | null;
  photoUrl: string | null;
  isLiving: boolean;
  deathYear?: number | null;
  deathDate?: string | null;
  isPlaceholder?: boolean;
  isLocked?: boolean;
  lastEditedByRole?: string | null;
}

export interface UnionNode {
  id: string;
  treeId: string;
  unionType: UnionType;
  startYear: number | null;
  endYear?: number | null;
  partnerIds: string[];
  childIds: string[];
}

export interface SubmissionRecord {
  id: string;
  treeId: string;
  status: SubmissionStatus;
  submittedByName: string;
  anchorText: string | null;
  anchorRelation: AnchorRelationType | null;
  candidatePersonId: string | null;
  candidatePersonIds?: string[];
  matchScore: number | null;
  clusterPersonIds: string[];
  createdAt: string;
}

export interface WaypointCoord {
  x: number;
  y: number;
}

export interface TreeLayoutOverrides {
  nodes: Record<string, WaypointCoord>;
  edges: Record<string, WaypointCoord[]>;
}

export interface GraphState {
  treeId: string;
  title: string;
  rootPersonId: string | null;
  persons: PersonNode[];
  unions: UnionNode[];
  layoutOverrides?: TreeLayoutOverrides;
}

export interface ComponentCluster {
  componentId: string;
  isMain: boolean;
  personIds: string[];
  unionIds: string[];
  label: string;
}

export interface MatchCandidate {
  personId: string;
  displayName: string;
  birthYear: number | null;
  score: number;
  breakdown: {
    nameSimilarity: number;
    phoneticMatch: number;
    birthYearProximity: number;
    neighborOverlap: number;
  };
  tier: "auto_link" | "needs_review" | "distinct";
}

export type KinshipLineageSide =
  | "maternal"
  | "paternal"
  | "both"
  | "self"
  | "unknown";

export interface KinshipStep {
  personId: string;
  displayName: string;
  edge: "start" | "up" | "down" | "spouse";
}

export interface KinshipResult {
  meId: string;
  targetId: string;
  label: string;
  canonicalKey?: string;
  lineageSide: KinshipLineageSide;
  viaParentName?: string | null;
  upSteps: number;
  downSteps: number;
  spouseHops: number;
  path: KinshipStep[];
}
