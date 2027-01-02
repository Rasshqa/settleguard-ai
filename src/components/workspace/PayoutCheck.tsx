"use client";

import { useState } from "react";
import type { PayoutPreview } from "@/lib/upload/payout";

const money = (n: number) => (n < 0 ? "−" : "") + "Rp" + Math.abs(n).toLocaleString("id-ID");

export default function PayoutCheck({ store }: { store: string }) {
  const [result, show] = useState<PayoutPreview>();
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  async function check(body: FormData) {
    setBusy(true);
    show(undefined);
    fail("");
    try {
      const res = await fetch("/api/v1/payout-preview", { method: "POST", headers: { "X-Store-Id": store }, body });
      const data = await res.json();
      if (res.ok) show(data);
      else fail(res.status === 413 ? "Ukuran file melewati batas." : data.error || "Periksa file dan akses toko.");
    } catch { fail("Pemeriksaan gagal. Silakan coba lagi."); }
    finally { setBusy(false); }
  }
  return <details className="rounded-xl border p-4">
    <summary className="cursor-pointer font-bold">Bandingkan pencairan marketplace dan kredit bank</summary>
    <p className="my-3">Simulasi terpisah dari audit pesanan. Gunakan contoh sintetis tanpa nama atau nomor rekening.
      Hanya satu payout final dan satu kredit dengan referensi PAY- serta tanggal yang persis sama.
      CSV, TSV atau TXT bertab, maksimal 200 baris dan 2 MB per file, total di bawah 4 MB.</p>
    <form onChange={() => { show(undefined); fail(""); }} onSubmit={event => {
      event.preventDefault();
      void check(new FormData(event.currentTarget));
    }}>
      <fieldset disabled={busy} className="space-y-3">
        {["payout", "bank"].map(side => <div key={side}>
          <a className="underline" download href={"/samples/" + side + ".csv"}>Unduh contoh {side}</a>
          <label className="block">{side === "bank" ? "Mutasi bank" : "Payout marketplace"}
            <input className="block w-full" type="file" name={side} required accept=".csv,.tsv,.txt" />
          </label>
        </div>)}
        <button className="rounded-full bg-lime px-4 py-2 font-bold text-ink">{busy ? "Memeriksa…" : "Bandingkan payout"}</button>
      </fieldset>
    </form>
    {error && <p role="alert">{error}</p>}
    {result && <section className="mt-4 max-h-96 space-y-2 overflow-auto break-words">
      <p role="status">{result.pairs.length} pasangan · {result.unmatched.length} baris tidak dapat dicocokkan</p>
      <p>Selisih = kredit bank dikurangi payout. Periksa penyebab selisih sebelum menarik kesimpulan. Hasil tidak disimpan.</p>
      {result.pairs.map(({ reference, payout, bank, delta }) => <article key={reference} className="border-t py-2">
        <strong>{reference} · {payout.date}</strong>
        <p>Payout baris {payout.row} {money(payout.amount)} · Kredit baris {bank.row} {money(bank.amount)}</p>
        <p>{delta === 0 ? "Nominal sesuai" : "Perlu verifikasi"} · Selisih {delta > 0 && "+"}{money(delta)}</p>
      </article>)}
      {result.unmatched.map(r => <p key={r.side + r.row}>{r.side === "bank" ? "Bank" : "Payout"} baris {r.row} · {r.reason}</p>)}
    </section>}
  </details>;
}
