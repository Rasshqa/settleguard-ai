import { createHash, randomBytes } from "node:crypto";
import * as XLSX from "xlsx";
import { getPool } from "@/lib/db/pool";
import { ORDER_FIELDS, RELEASE_FIELDS } from "@/lib/upload/columns";
import { UploadValidationError } from "@/lib/upload/parse";

function receipt(owner: string, format: string, files: Buffer[]) {
  const hashes = files.map(bytes => createHash("sha256").update(bytes).digest("hex"));
  return ["receipt", owner, format, ...hashes].join(":");
}

export async function issue(owner: string, format: string, scenario: string) {
  const nonce = randomBytes(12).toString("hex");
  function encode(rows: (string | number)[][]) {
    if (format !== "xlsx") return Buffer.from(rows.map(row => row.join(format === "csv" ? "," : "\t")).join("\r\n"));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Detail");
    return XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
  }
  const orders: (string | number)[][] = [[...ORDER_FIELDS]];
  const releases: (string | number)[][] = [[...RELEASE_FIELDS]];
  for (const i of [1, 2]) {
    const id = ["shopee", "SIM-" + nonce + "-" + i, "KOPI-" + i];
    const gross = i === 1 ? 120000 : 50000;
    const admin = i === 1 ? (scenario === "return" ? 9600 : 4800) : 1001;
    const shipping = i === 1 ? 0 : 5000;
    const gap = scenario === "gap" && i === 2 ? 1 : 0;
    orders.push([...id, "2026-01-0" + i, 1, gross, gross / 2,
      String(scenario === "return" && i === 2), "", "", "", "", ""]);
    releases.push([...id, gross, admin, shipping, gross - admin - shipping - gap, "RELEASED"]);
  }
  const files = [encode(orders), encode(releases)];
  const saved = await getPool().query(
    `INSERT INTO upload_sessions(owner_hash,expires_at)
     SELECT $1,expires_at FROM upload_sessions WHERE owner_hash=$2 AND expires_at>now()`,
    [receipt(owner, format, files), owner]);
  if (!saved.rowCount) throw new Error("Expired");
  return files.map(file => file.toString("base64"));
}

// Consume once before parsing. Never trust a client filename, context or mapping.
export async function redeem(owner: string, form: FormData) {
  const format = form.get("format");
  const orders = form.get("file"), releases = form.get("release_file");
  if (Array.from(form.keys()).length !== 3 || typeof format !== "string" ||
      !["csv","tsv","xlsx"].includes(format) || !(orders instanceof File) || !(releases instanceof File))
    throw new UploadValidationError("Pilih dua berkas contoh.");
  const files = await Promise.all([orders, releases].map(async f => Buffer.from(await f.arrayBuffer())));
  const used = await getPool().query(
    "DELETE FROM upload_sessions WHERE owner_hash=$1 AND expires_at>now() RETURNING owner_hash",
    [receipt(owner, format, files)]);
  if (!used.rowCount) throw new UploadValidationError("Paket berbeda, kedaluwarsa atau sudah digunakan. Unduh paket baru.", 403);
  const clean = new FormData();
  for (const [index, prefix] of ["", "release_"].entries()) {
    clean.set(prefix + "file", new Blob([new Uint8Array(files[index])]), "simulasi-" + index + "." + format);
    clean.set(prefix + "column_map", JSON.stringify(index ? RELEASE_FIELDS : ORDER_FIELDS));
    if (format === "xlsx") clean.set(prefix + "sheet_name", "Detail");
  }
  clean.set("pair", "1");
  clean.set("marketplace", "shopee");
  clean.set("ytd_prior_revenue_idr", "0");
  clean.set("margin_percent", "20");
  return clean;
}
