import { reportTable, SheetError } from "./detail-sheet";

const fields = ["reference", "date", "amount_idr", "type", "transfer"];
type Side = "payout" | "bank";
type Row = { side: Side; row: number; date: string; amount: number; type: string; transfer: string };
type Pair = { reference: string; payout: Row; bank: Row; delta: number };
export type PayoutPreview = { pairs: Pair[]; unmatched: { side: Side; row: number; reason: string }[] };

export function comparePayouts(payout: ReturnType<typeof reportTable>, bank: ReturnType<typeof reportTable>) {
  const result: PayoutPreview = { pairs: [], unmatched: [] };
  const groups = new Map<string, Row[]>();
  function skip({ side, row }: Row, reason: string) {
    result.unmatched.push({ side, row, reason });
  }
  function collect(table: typeof payout, side: Side) {
    const indices = fields.map(field => table.headers.indexOf(field));
    if (table.headers.length !== fields.length || indices.includes(-1))
      throw new SheetError("Gunakan tepat lima kolom templat tanpa data rekening.");
    table.rows.forEach((values, i) => {
      const [ref, date, amount, type, transfer] = indices.map(j => String(values[j]));
      const row = table.positions[i];
      const types = side === "bank" ? ["CREDIT", "DEBIT"] : ["RELEASED", "PENDING"];
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
          new Date(date).toISOString().slice(0, 10) !== date || !/^[1-9]\d{0,11}$/.test(amount) ||
          !types.includes(type) || !["SINGLE", "GROUPED"].includes(transfer)) {
        throw new SheetError(`${side === "bank" ? "Bank" : "Marketplace"} baris ${row}: periksa tanggal, Rupiah bulat, jenis dan transfer.`);
      }
      const item = { side, row, date, amount: Number(amount), type, transfer };
      if (!/^PAY-[A-Za-z0-9_-]{1,48}$/.test(ref)) return skip(item, "Referensi kosong atau di luar templat");
      const group = groups.get(ref) ?? [];
      group.push(item);
      groups.set(ref, group);
    });
  }
  collect(payout, "payout");
  collect(bank, "bank");
  for (const [reference, rows] of groups) {
    const payouts = rows.filter(r => r.side === "payout");
    const credits = rows.filter(r => r.side === "bank");
    const [p] = payouts, [b] = credits;
    // Count every occurrence before filtering, including pending and debit lines.
    const reason = payouts.length > 1 || credits.length > 1 ? "Referensi berulang"
      : rows.some(r => r.transfer !== "SINGLE") ? "Transfer gabungan"
      : b?.type === "DEBIT" ? "Debit bank"
      : p?.type === "PENDING" ? "Payout belum final"
      : !p || !b ? "Referensi pasangan tidak ditemukan"
      : p.date !== b.date ? "Tanggal berbeda" : "";
    if (reason) rows.forEach(r => skip(r, reason));
    else result.pairs.push({ reference, payout: p, bank: b, delta: b.amount - p.amount });
  }
  return result;
}
