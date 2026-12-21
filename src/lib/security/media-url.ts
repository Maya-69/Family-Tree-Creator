/**
 * Appends a short-lived tree-scoped media token (`?m=...`) to local photo URLs
 * for rendering inside authorized tree views without exposing capability tokens.
 */
export function withMediaToken(
  photoUrl: string | null | undefined,
  mediaToken?: string
): string | null {
  if (!photoUrl) return null;
  if (!mediaToken) return photoUrl;
  if (!photoUrl.startsWith("/api/uploads/photo/")) return photoUrl;
  const sep = photoUrl.includes("?") ? "&" : "?";
  return `${photoUrl}${sep}m=${encodeURIComponent(mediaToken)}`;
}
