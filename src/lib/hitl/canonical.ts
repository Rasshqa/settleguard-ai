export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) {
    return "null";
  }

  if (value instanceof Date) {
    return JSON.stringify(value.toISOString());
  }

  if (Array.isArray(value)) {
    const items = value.map((item) =>
      item === undefined ? "null" : canonicalJson(item)
    );
    return `[${items.join(",")}]`;
  }

  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    const parts: string[] = [];

    for (const key of keys) {
      const propValue = record[key];
      if (propValue === undefined) {
        continue;
      }
      parts.push(`${JSON.stringify(key)}:${canonicalJson(propValue)}`);
    }

    return `{${parts.join(",")}}`;
  }

  return JSON.stringify(value);
}

export function revisionContent(base: string, version: number, edits: Record<string, unknown>) {
  return { base, version: version + 1, edits };
}
