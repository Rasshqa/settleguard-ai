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
}

export function SkuMarginTab({
  transactions,
  findings,
  skuPriceUpdates,
  storeContext,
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
        isApproved: r.is_approved,
      })),
    [rows]
  );

  const erodedCount = rows.filter((r) => r.is_eroded).length;
  const approvedCount = rows.filter((r) => r.is_approved).length;

  if (rows.length === 0) {
    return (
      <section className="bg-white rounded-3xl p-6 border border-border-soft text-sm text-muted">
        Belum ada data SKU ternormalisasi pada batch ini untuk simulasi margin.
        Jika batch menggunakan preset Schema Drift, tunggu hingga normalisasi
        agen selesai.
      </section>
    );
  }

  return (
    <div className="space-y-5">
      {/* Chart Card */}
      <section className="bg-white rounded-3xl p-5 sm:p-6 border border-border-soft space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-ink">
              Simulasi Margin SKU vs Target {formatBpsPercent(targetMarginBps)}
            </h3>
            <p className="text-xs text-muted">
              Perbandingan margin bersih saat ini terhadap margin proyeksi
              rekomendasi atau harga yang telah disetujui di HITL Gate 3.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-1 text-[11px] font-semibold text-rose-800">
              <TrendingDown className="w-3.5 h-3.5" />
              {erodedCount} Terkikis
            </span>
            {approvedCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {approvedCount} Disetujui
              </span>
            )}
          </div>
        </div>

        <div className="w-full h-72 sm:h-80">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              margin={{ top: 12, right: 16, left: 0, bottom: 20 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E5E1D6" />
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
                tick={{ fill: "#6B7280", fontSize: 11 }}
                width={46}
              />
              <Tooltip
                formatter={(value: number, name: string) => [
                  `${Number(value).toFixed(2)}%`,
                  name,
                ]}
                contentStyle={{
                  backgroundColor: "#1A1A1A",
                  border: "1px solid rgba(255,255,255,0.12)",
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
                stroke="#DC2626"
                strokeDasharray="5 4"
                label={{
                  value: `Target ${targetMarginPct}%`,
                  position: "insideTopRight",
                  fill: "#DC2626",
                  fontSize: 11,
                  fontWeight: 700,
                }}
              />
              <Bar
                dataKey="currentPct"
                name="Margin Saat Ini (%)"
                fill="#52525B"
                radius={[6, 6, 0, 0]}
              />
              <Bar
                dataKey="projectedPct"
                name="Margin Proyeksi / Disetujui (%)"
                fill="#10B981"
                radius={[6, 6, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Integer Rupiah SKU Table */}
      <section className="bg-white rounded-3xl p-5 sm:p-6 border border-border-soft overflow-hidden space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-ink">
            Rincian Harga &amp; Margin per SKU (Integer Rupiah)
          </h3>
          <span className="font-mono text-xs text-muted">
            {rows.length} SKU aktif
          </span>
        </div>

        <div className="overflow-x-auto -mx-2 px-2">
          <table className="w-full min-w-[680px] text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-border-soft text-muted">
                <th className="py-2.5 pr-4 font-semibold">SKU</th>
                <th className="py-2.5 pr-4 font-semibold">Status</th>
                <th className="py-2.5 pr-4 font-semibold text-right">
                  Harga Saat Ini
                </th>
                <th className="py-2.5 pr-4 font-semibold text-right">
                  HPP / Unit
                </th>
                <th className="py-2.5 pr-4 font-semibold text-right">
                  Margin Awal
                </th>
                <th className="py-2.5 pr-4 font-semibold text-right">
                  Rekomendasi / Final
                </th>
                <th className="py-2.5 font-semibold text-right">
                  Margin Proyeksi
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-soft/70 font-mono tabular-nums">
              {rows.map((row) => (
                <tr key={row.sku_code} className="hover:bg-cream/50 transition">
                  <td className="py-3 pr-4 whitespace-nowrap font-bold text-ink">
                    {row.sku_code}
                    <span className="block font-sans text-[10px] font-normal text-muted uppercase">
                      {row.marketplace} · {row.total_quantity} pcs
                    </span>
                  </td>
                  <td className="py-3 pr-4 whitespace-nowrap font-sans">
                    {row.is_approved ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-900 px-2.5 py-0.5 text-[10px] font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        Disetujui
                      </span>
                    ) : row.is_eroded ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 text-rose-900 px-2.5 py-0.5 text-[10px] font-bold">
                        <TrendingDown className="w-3 h-3" />
                        Terkikis
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-cream-soft text-charcoal px-2.5 py-0.5 text-[10px] font-bold">
                        <TrendingUp className="w-3 h-3" />
                        Sehat
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-right whitespace-nowrap text-ink">
                    {formatRupiah(row.current_price_idr)}
                  </td>
                  <td className="py-3 pr-4 text-right whitespace-nowrap text-charcoal">
                    <span>{formatRupiah(row.cogs_idr)}</span>
                    {row.cogs_estimated && (
                      <span className="ml-1.5 inline-flex rounded-full bg-zinc-100 border border-zinc-200 px-1.5 py-0.5 font-sans text-[9px] font-semibold text-zinc-700">
                        Estimasi
                      </span>
                    )}
                  </td>
                  <td
                    className={`py-3 pr-4 text-right whitespace-nowrap font-semibold ${
                      row.current_margin_bps < targetMarginBps
                        ? "text-rose-700"
                        : "text-emerald-700"
                    }`}
                  >
                    {formatBpsPercent(row.current_margin_bps)}
                  </td>
                  <td className="py-3 pr-4 text-right whitespace-nowrap text-ink font-semibold">
                    {formatRupiah(row.target_price_idr)}
                    {row.is_approved && (
                      <span className="block font-sans text-[9px] font-normal text-emerald-700">
                        Gate 3 Tersimpan
                      </span>
                    )}
                  </td>
                  <td
                    className={`py-3 text-right whitespace-nowrap font-bold ${
                      row.projected_margin_bps >= targetMarginBps
                        ? "text-emerald-700"
                        : "text-amber-700"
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
