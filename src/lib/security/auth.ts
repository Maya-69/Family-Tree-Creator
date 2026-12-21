import crypto from "node:crypto";
import { cookies } from "next/headers";

export const SESSION_COOKIE_NAME = "kinweave_session";
export const MEDIA_COOKIE_NAME = "kinweave_media";
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
const UPLOAD_TICKET_TTL_SECONDS = 15 * 60; // 15 minutes
const MEDIA_COOKIE_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

function getServerSecret(): string {
  const configured =
    process.env.SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (configured && configured.trim().length > 0) {
    return configured.trim();
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Missing SESSION_SECRET or SUPABASE_SERVICE_ROLE_KEY in production environment."
    );
  }
  return "kinweave-local-dev-secret-change-in-prod";
}

function deriveKey(purpose: string): Buffer {
  return crypto
    .createHash("sha256")
    .update(`${purpose}:${getServerSecret()}`, "utf8")
    .digest();
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export interface SessionUser {
  accountId: string;
  email: string;
  displayName: string;
}

interface SessionPayload extends SessionUser {
  exp: number;
}

export function signSessionToken(user: SessionUser): string {
  const payload: SessionPayload = {
    ...user,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", deriveKey("session"))
    .update(encoded, "utf8")
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionUser | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", deriveKey("session"))
    .update(encoded, "utf8")
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SessionPayload;
    if (!parsed.accountId || !parsed.email || !parsed.exp) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return {
      accountId: parsed.accountId,
      email: parsed.email,
      displayName: parsed.displayName,
    };
  } catch {
    return null;
  }
}

export async function getCurrentSessionUser(): Promise<SessionUser | null> {
  try {
    const cookieStore = await cookies();
    const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!raw) return null;
    return verifySessionToken(raw);
  } catch {
    return null;
  }
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}

export interface TreeTokenSet {
  admin: string;
  contributor: string;
  viewer: string;
}

export function encryptTreeTokens(tokens: TreeTokenSet): string {
  const key = deriveKey("token-vault");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(tokens), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptTreeTokens(payload: string | null | undefined): TreeTokenSet | null {
  if (!payload) return null;
  const parts = payload.split(".");
  if (parts.length !== 3) return null;
  try {
    const [ivB64, tagB64, dataB64] = parts;
    const key = deriveKey("token-vault");
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(ivB64, "base64url")
    );
    decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64url")),
      decipher.final(),
    ]);
    return JSON.parse(decrypted.toString("utf8")) as TreeTokenSet;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Short-lived Upload Ticket (for anonymous pre-tree avatar upload)
// ---------------------------------------------------------------------------

export function createUploadTicket(): string {
  const payload = {
    scope: "new-tree-upload",
    nonce: crypto.randomBytes(12).toString("base64url"),
    exp: Math.floor(Date.now() / 1000) + UPLOAD_TICKET_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", deriveKey("upload-ticket"))
    .update(encoded, "utf8")
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyUploadTicket(ticket: string | null | undefined): boolean {
  if (!ticket || typeof ticket !== "string") return false;
  const parts = ticket.split(".");
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return false;

  const expectedSig = crypto
    .createHmac("sha256", deriveKey("upload-ticket"))
    .update(encoded, "utf8")
    .digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as { scope?: string; exp?: number };
    return (
      parsed.scope === "new-tree-upload" &&
      typeof parsed.exp === "number" &&
      parsed.exp >= Math.floor(Date.now() / 1000)
    );
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Tree-Scoped Media Access Cookie & Short-Lived Media Token
// ---------------------------------------------------------------------------

export interface MediaAccessGrants {
  treeIds: string[];
  filenames: string[];
}

export function signMediaAccessCookie(grants: MediaAccessGrants): string {
  const payload = {
    treeIds: [...new Set(grants.treeIds)].slice(-20),
    filenames: [...new Set(grants.filenames)].slice(-10),
    exp: Math.floor(Date.now() / 1000) + MEDIA_COOKIE_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", deriveKey("media-cookie"))
    .update(encoded, "utf8")
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyMediaAccessCookie(
  rawCookie: string | null | undefined
): MediaAccessGrants {
  if (!rawCookie) return { treeIds: [], filenames: [] };
  const parts = rawCookie.split(".");
  if (parts.length !== 2) return { treeIds: [], filenames: [] };
  const [encoded, sig] = parts;
  if (!encoded || !sig) return { treeIds: [], filenames: [] };

  const expectedSig = crypto
    .createHmac("sha256", deriveKey("media-cookie"))
    .update(encoded, "utf8")
    .digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { treeIds: [], filenames: [] };
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as { treeIds?: unknown; filenames?: unknown; exp?: number };
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return { treeIds: [], filenames: [] };
    }
    return {
      treeIds: Array.isArray(parsed.treeIds)
        ? parsed.treeIds.filter((x): x is string => typeof x === "string")
        : [],
      filenames: Array.isArray(parsed.filenames)
        ? parsed.filenames.filter((x): x is string => typeof x === "string")
        : [],
    };
  } catch {
    return { treeIds: [], filenames: [] };
  }
}

export async function readMediaAccessGrants(): Promise<MediaAccessGrants> {
  try {
    const cookieStore = await cookies();
    return verifyMediaAccessCookie(cookieStore.get(MEDIA_COOKIE_NAME)?.value);
  } catch {
    return { treeIds: [], filenames: [] };
  }
}

export function mediaCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MEDIA_COOKIE_TTL_SECONDS,
  };
}

export function createMediaAccessToken(treeId: string): string {
  const payload = {
    treeId,
    exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60, // 12h
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", deriveKey("media-token"))
    .update(encoded, "utf8")
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyMediaAccessToken(token: string | null | undefined): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", deriveKey("media-token"))
    .update(encoded, "utf8")
    .digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as { treeId?: string; exp?: number };
    if (!parsed.treeId || !parsed.exp) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed.treeId;
  } catch {
    return null;
  }
}
