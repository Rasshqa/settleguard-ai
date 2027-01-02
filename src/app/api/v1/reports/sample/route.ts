import * as XLSX from "xlsx";
import { CANONICAL_HEADERS } from "@/lib/demo/bundles";

// Pure download. No database, session, audit or provider calls.
export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const format = params.get("format");
  const raw = params.get("seed");
  if ((format !== "csv" && format !== "xlsx") || (raw !== null && !/^[1-9]\d{0,3}$/.test(raw))) {
    return new Response("Pilih CSV atau XLSX dan nomor contoh 1–9999.", { status: 400 });
  }

  const headers = [...CANONICAL_HEADERS];
  const rows: (string | number)[][] = [headers];
  if (raw) {
    const seed = Number(raw);
    const market = seed % 2 ? "shopee" : "tiktok_shop";
    const gross = 100_000 + seed * 20_000;
    function order(i: number, amount: number, admin: number, shipping: number, returned: boolean) {
      rows.push([market, `CONTOH-${seed}-${i}`, `KOPI-${i}`, `2026-01-0${i}`, 1,
        amount, amount / 2, admin, shipping, amount - admin - shipping,
        String(returned), "", "", "", "", ""]);
    }
    order(1, gross, gross * (seed % 2 ? 8 : 6.5) / 100, 0, false);
    order(2, 50_000, 1000 + seed, 5000, true);
    order(3, 100_000, 0, 0, false);
    // Exercise name-based mapping without inventing aliases.
    if (seed % 2 === 0) for (const row of rows) [row[0], row[1]] = [row[1], row[0]];
  }

  const name = raw ? "contoh-" + raw : "templat";
  const attachment = { "Content-Disposition": `attachment; filename="${name}.${format}"` };
  if (format === "csv") {
    return new Response(rows.map(row => row.join(",")).join("\r\n") + "\r\n", {
      headers: { ...attachment, "Content-Type": "text/csv; charset=utf-8" },
    });
  }
  const book = XLSX.utils.book_new();
  if (raw) {
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
      ["Ringkasan", "Jumlah pesanan"], ["Semua pesanan", rows.length - 1],
    ]), "Summary");
    rows[1][headers.indexOf("order_id")] = "00012345678901234567" + raw;
    rows.unshift(["Contoh transaksi sintetis"], ["Periode", "Januari 2026"], []);
  }
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Detail");
  return new Response(XLSX.write(book, { type: "buffer", bookType: "xlsx" }), {
    headers: { ...attachment, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  });
}
