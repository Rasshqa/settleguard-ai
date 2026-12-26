"use client";

import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CheckCircle2, TrendingDown, TrendingUp } from "lucide-react";
import {
  formatBpsPercent,
  formatRupiah,
  type AuditFinding,
  type SettlementTransaction,
  type SkuPriceUpdate,
  type StoreContext,
} from "@/lib/domain/types";
import { buildSkuMarginRows } from "@/components/workspace/sku-margin-helpers";

export interface SkuMarginTabProps {
  transactions: SettlementTransaction[];
  findings: AuditFinding[];
  skuPriceUpdates: SkuPriceUpdate[];
  storeContext: StoreContext;
  onJumpToSteps?: () => void;
}

export function SkuMarginTab({
  transactions,
  findings,
  skuPriceUpdates,
  storeContext,
  onJumpToSteps,
}: SkuMarginTabProps) {
  const targetMarginBps = storeContext.target_margin_bps || 1500;
  const targetMarginPct = Number((targetMarginBps / 100).toFixed(2));

  const rows = useMemo(
    () =>
      buildSkuMarginRows(
        transactions,
        findings,
        skuPriceUpdates,
        targetMarginBps
      ),
    [transactions, findings, skuPriceUpdates, targetMarginBps]
  );

  const chartData = useMemo(
    () =>
      rows.map((r) => ({
        sku: r.sku_code,
        currentPct: Number((r.current_margin_bps / 100).toFixed(2)),
        projectedPct: Number((r.projected_margin_bps / 100).toFixed(2)),
      })),
    [rows]
  );

  const erodedCount = rows.filter((r) => r.is_eroded).length;
  const approvedCount = rows.filter((r) => r.is_approved).length;

  if (rows.length === 0) {
    return (
      <section className="space-y-3 border-y border-border-soft py-8 text-sm text-muted">
        <p className="font-bold text-ink">Belum ada data produk untuk dibandingkan.</p>
        <p className="max-w-xl leading-relaxed">
          Perhitungan keuntungan per produk akan muncul otomatis begitu laporan
          penjualan Anda selesai dibaca.
        </p>
        {onJumpToSteps && (
          <button
            type="button"
            onClick={onJumpToSteps}
            className="inline-flex min-h-[44px] items-center rounded-full bg-charcoal px-4 text-xs font-bold text-lime transition-colors hover:bg-charcoal-deep"
          >
            Lihat Progres Perhitungan
          </button>
        )}
      </section>
    );
  }

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div>
            <h3 className="text-lg font-bold text-ink">
              Perbandingan untung bersih vs target{" "}
              {formatBpsPercent(targetMarginBps)}
            </h3>
            <p className="text-xs text-muted sm:text-sm">
              Membandingkan untung bersih saat ini dengan perkiraan untung
              setelah penyesuaian harga.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {erodedCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-danger/30 bg-danger-soft px-3 py-1 text-xs font-bold text-danger">
                <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
                {erodedCount} Perlu Dinaikkan
              </span>
            )}
            {approvedCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-charcoal px-3 py-1 text-xs font-bold text-lime">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {approvedCount} Disetujui
              </span>
            )}
          </div>
        </div>

        <div className="h-72 w-full rounded-3xl border border-border-soft bg-white p-4 sm:h-80 sm:p-5">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              margin={{ top: 16, right: 16, left: 0, bottom: 20 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#DDD8CA" />
              <XAxis
                dataKey="sku"
                tick={{ fill: "#232323", fontSize: 11 }}
                interval={0}
                angle={rows.length > 5 ? -20 : 0}
                textAnchor={rows.length > 5 ? "end" : "middle"}
                height={rows.length > 5 ? 52 : 32}
              />
              <YAxis
                tickFormatter={(val) => `${val}%`}
                tick={{ fill: "#595852", fontSize: 11 }}
                width={46}
              />
              <Tooltip
                formatter={(value: number, name: string) => [
                  `${Number(value).toFixed(2)}%`,
                  name,
                ]}
                contentStyle={{
                  backgroundColor: "#1A1A1A",
                  border: "1px solid rgba(255,255,255,0.14)",
                  borderRadius: "12px",
                  color: "#F7F5EE",
                  fontSize: "12px",
                }}
                itemStyle={{ color: "#F7F5EE" }}
                labelStyle={{ color: "#E2FA84", fontWeight: 700 }}
              />
              <Legend wrapperStyle={{ fontSize: "12px" }} />
              <ReferenceLine
                y={targetMarginPct}
                stroke="#B91C1C"
                strokeDasharray="5 4"
                label={{
                  value: `Target ${targetMarginPct}%`,
                  position: "insideTopRight",
                  fill: "#B91C1C",
                  fontSize: 11,
                  fontWeight: 700,
                }}
              />
              <Bar
                dataKey="currentPct"
                name="Untung Saat Ini (%)"
                fill="#595852"
                radius={[6, 6, 0, 0]}
              />
              <Bar
                dataKey="projectedPct"
                name="Untung Baru (%)"
                fill="#232323"
                radius={[6, 6, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="space-y-3 overflow-hidden border-t border-border-soft pt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-ink">
            Rincian harga &amp; untung per produk
          </h3>
          <span className="font-mono text-xs text-muted">
            {rows.length} produk
          </span>
        </div>

        <div className="-mx-2 overflow-x-auto px-2">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-charcoal/20 text-muted">
                <th className="py-3 pr-4 font-semibold">Kode Produk</th>
                <th className="py-3 pr-4 font-semibold">Status</th>
                <th className="py-3 pr-4 text-right font-semibold">
                  Harga Sekarang
                </th>
                <th className="py-3 pr-4 text-right font-semibold">
                  Modal / Pcs
                </th>
                <th className="py-3 pr-4 text-right font-semibold">
                  Untung Awal
                </th>
                <th className="py-3 pr-4 text-right font-semibold">
                  Saran Harga Baru
                </th>
                <th className="py-3 text-right font-semibold">
                  Perkiraan Untung
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-soft font-mono tabular-nums">
              {rows.map((row) => (
                <tr key={row.sku_code} className="transition hover:bg-cream-soft/50">
                  <td className="whitespace-nowrap py-3.5 pr-4 font-bold text-ink">
                    {row.sku_code}
                    <span className="block font-sans text-[11px] font-normal text-muted uppercase">
                      {row.marketplace} · {row.total_quantity} pcs
                    </span>
                  </td>
                  <td className="whitespace-nowrap py-3.5 pr-4 font-sans">
                    {row.is_approved ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-charcoal px-2.5 py-0.5 text-[11px] font-bold text-lime">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Disetujui
                      </span>
                    ) : row.is_eroded ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-danger/30 bg-danger-soft px-2.5 py-0.5 text-[11px] font-bold text-danger">
                        <TrendingDown className="h-3 w-3" aria-hidden="true" />
                        Untung Tipis
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-cream-soft px-2.5 py-0.5 text-[11px] font-semibold text-charcoal">
                        <TrendingUp className="h-3 w-3" aria-hidden="true" />
                        Aman
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap py-3.5 pr-4 text-right text-ink">
                    {formatRupiah(row.current_price_idr)}
                  </td>
                  <td className="whitespace-nowrap py-3.5 pr-4 text-right text-charcoal">
                    <span>{formatRupiah(row.cogs_idr)}</span>
                    {row.cogs_estimated && (
                      <span className="ml-1.5 inline-flex rounded-full bg-cream-soft px-2 py-0.5 font-sans text-[10px] font-semibold text-muted">
                        Perkiraan
                      </span>
                    )}
                  </td>
                  <td
                    className={`whitespace-nowrap py-3.5 pr-4 text-right font-semibold ${
                      row.current_margin_bps < targetMarginBps
                        ? "text-danger"
                        : "text-ink"
                    }`}
                  >
                    {formatBpsPercent(row.current_margin_bps)}
                  </td>
                  <td className="whitespace-nowrap py-3.5 pr-4 text-right font-bold text-ink">
                    {formatRupiah(row.target_price_idr)}
                    {row.is_approved && (
                      <span className="block font-sans text-[10px] font-medium text-charcoal">
                        Sudah disimpan
                      </span>
                    )}
                  </td>
                  <td
                    className={`whitespace-nowrap py-3.5 text-right font-bold ${
                      row.projected_margin_bps >= targetMarginBps
                        ? "text-ink"
                        : "text-danger"
                    }`}
                  >
                    {formatBpsPercent(row.projected_margin_bps)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
