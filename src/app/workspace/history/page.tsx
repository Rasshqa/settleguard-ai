import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { merchantCookie, ownerHash } from "@/lib/session";
import { history } from "@/lib/merchant/history";

export const dynamic = "force-dynamic";

const statuses = { PROCESSING: "Diproses", WAITING_HITL: "Menunggu tinjauan", COMPLETED: "Selesai", FAILED: "Gagal" };
const gates: Record<string, string> = { GATE_1_DISPUTE: "Sanggahan", GATE_2_TAX_PMK37: "Pajak", GATE_3_SKU_PRICING: "Harga SKU" };
const decisions: Record<string, string> = { APPROVED: "Disetujui", EDITED: "Diubah", REJECTED: "Ditolak",
  ACTIVE_PENDING: "Menunggu tinjauan", QUEUED_PENDING: "Dalam antrean" };
const rupiah = (n: string) => "Rp" + BigInt(n).toLocaleString("id-ID");

export default async function HistoryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const token = (await cookies()).get(merchantCookie)?.value;
  const data = await history(ownerHash(token), await searchParams);
  if (!data) notFound();
  const start = "/workspace/history?store=" + data.store;
  const filtered = start + (data.status ? "&status=" + data.status : "");
  return <main className="mx-auto max-w-3xl space-y-5 px-5 py-10 text-ink">
    <Link prefetch={false} className="underline" href="/workspace">Kembali ke ruang kerja</Link>
    <h1 className="break-words text-3xl font-bold">{data.batch ? "Detail audit" : "Riwayat audit"} · {data.name}</h1>
    <p>Hanya baca · Urutan unggahan terbaru. Rentang tanggal mengikuti transaksi yang tersimpan.</p>
    {data.batch ? <a href={start} className="underline">Semua audit toko</a> :
      <nav aria-label="Filter status" className="flex flex-wrap gap-3">
        {Object.entries({ "": "Semua", ...statuses }).map(([key, label]) =>
          <a key={key} className="rounded-full border px-3 py-2 aria-current:bg-lime"
            aria-current={(data.status ?? "") === key ? "page" : undefined}
            href={key ? start + "&status=" + key : start}>{label}</a>)}
      </nav>}
    {!data.rows.length && <p>Belum ada audit untuk pilihan ini.</p>}
    {data.rows.map(row => <article key={row.id} className="space-y-3 rounded-2xl border border-ink/20 bg-white p-5">
      <h2 className="font-bold">{row.marketplace === "tiktok_shop" ? "TikTok Shop" : row.marketplace === "shopee" ? "Shopee" : row.marketplace} · {row.source} · {statuses[row.status] ?? row.status}</h2>
      <p>Diunggah {row.created_at.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB</p>
      {row.first_date && <p>Transaksi {row.first_date} – {row.last_date}</p>}
      {row.status === "COMPLETED" || row.status === "WAITING_HITL" ? <>
        <p>{row.total_orders} pesanan · Omzet {rupiah(row.gross_revenue_idr)}</p>
        <p>{row.findings} temuan · Potensi selisih {rupiah(row.detected_leakage_idr)}</p>
      </> : <p>Hasil audit belum tersedia.</p>}
      {data.batch ? <>
        <p className="break-all text-sm">ID audit {row.id}</p>
        <p>Versi aturan tersimpan · {row.rules || "Tidak tercatat"}</p>
        {row.reviews?.map(r => <p key={r.gate}>{gates[r.gate] ?? r.gate} · Usulan versi {r.version} · {decisions[r.decision] ?? r.decision}</p>)}
      </> : <a className="inline-block font-bold underline" href={start + "&batch=" + row.id}>Buka detail audit</a>}
    </article>)}
    <nav className="flex gap-5">
      {data.before && <a className="underline" href={filtered}>Terbaru</a>}
      {data.next && <a className="underline" href={filtered + "&before=" + data.next}>Lebih lama</a>}
    </nav>
  </main>;
}
