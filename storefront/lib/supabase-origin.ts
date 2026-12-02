import "server-only";

export function getSupabaseOrigin(): string | null {
  const value = process.env.SUPABASE_URL?.trim();
  if (!value) return null;

  try {
    const url = new URL(value);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (
      (url.protocol !== "https:" && !(url.protocol === "http:" && local))
      || url.pathname !== "/"
      || url.username
      || url.password
      || url.search
      || url.hash
    ) return null;

    return url.origin;
  } catch {
    return null;
  }
}
