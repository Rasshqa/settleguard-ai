// The public demo accepts only the two synthetic presets.
export function allowsLocalImport() {
  if (process.env.NODE_ENV !== "development" || process.env.SG_LOCAL_IMPORT !== "1") {
    return false;
  }
  const url = process.env.DATABASE_URL;
  if (!url || !URL.canParse(url)) return false;
  return ["127.0.0.1", "localhost"].includes(new URL(url).hostname);
}
