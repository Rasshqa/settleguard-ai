export type ReportSource = { format: "csv" | "xlsx" | "tsv" | "txt"; input: "file" | "paste" };

export function pastedReport(text: string) {
  return new File([text], "tempel.tsv", { type: "text/tab-separated-values" });
}

export function reportSource(file: File, pasted: boolean): ReportSource | null {
  const ext = file.name.split(".").at(-1)?.toLowerCase();
  if (!file.name.includes(".") || (ext !== "csv" && ext !== "xlsx" && ext !== "tsv" && ext !== "txt")) return null;
  if (pasted && ext !== "tsv") return null;
  if ((ext === "tsv" || ext === "txt") &&
      !["", "application/octet-stream", "text/plain", "text/tab-separated-values"].includes(file.type)) return null;
  return { format: ext, input: pasted ? "paste" : "file" };
}
