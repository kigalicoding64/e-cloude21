/** Prefix checks alone allow dot-segment escapes after URL normalization. */
export function ownsStoragePath(path: string, userId: string): boolean {
  if (!path.startsWith(`${userId}/`) || path.includes("\\")) return false;
  return path.split("/").every((part) => part.length > 0 && part !== "." && part !== "..");
}