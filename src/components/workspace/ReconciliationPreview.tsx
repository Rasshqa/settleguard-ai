import type { Reconciliation } from "@/lib/upload/paired";

const money = (value: number) => (value < 0 ? "−" : "") + "Rp" + Math.abs(value).toLocaleString("id-ID");
const delta = (value: number) => (value > 0 ? "+" : "") + money(value);

export default function ReconciliationPreview({ report }: { report: Reconciliation }) {
  return <section aria-label="Pratinjau rekonsiliasi" className="space-y-4 rounded-xl bg-white p-4 text-ink">
    <h3 role="status" className="text-lg font-bold">Perlu verifikasi · {report.differences.length} dari {report.checked} pesanan</h3>
    <p>Selisih belum terjelaskan dan belum tentu kerugian. Periksa rincian potongan atau penyesuaian di marketplace.
      Simpan kedua laporan asli. Pratinjau ini sementara. Audit biaya, pajak dan margin belum dijalankan.</p>
    <p className="text-sm">Selisih dihitung dari angka pencairan dikurangi acuan. Tanda + berarti lebih tinggi.
      Acuan dana bersih memakai bruto pencairan dikurangi admin dan ongkir. Periksa kedua selisih secara terpisah.</p>
    <div className="max-h-[32rem] space-y-4 overflow-auto" tabIndex={0}>
      {report.differences.map(item => <article key={item.order} className="space-y-2 border-t pt-3">
        <h4 className="break-words font-bold">Pesanan {report.orderSheet ?? "CSV"} baris {item.order} · Pencairan {report.releaseSheet ?? "CSV"} baris {item.release}</h4>
        <p>Bruto pesanan {money(item.orderGross)} · Bruto pencairan {money(item.releaseGross)}</p>
        <p className="font-bold">Selisih bruto {delta(item.grossDelta)}</p>
        <p>Admin {money(item.admin)} · Ongkir {money(item.shipping)}</p>
        <p>Acuan bersih {money(item.expected)} · Dana bersih dilaporkan {money(item.payout)}</p>
        <p className="font-bold">Selisih bersih {delta(item.payoutDelta)}</p>
      </article>)}
    </div>
  </section>;
}
