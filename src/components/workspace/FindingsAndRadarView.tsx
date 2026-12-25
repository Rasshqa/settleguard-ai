"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Scale,
  ShieldAlert,
  TrendingDown,
  Truck,
} from "lucide-react";
import {
  formatBpsPercent,
  formatRupiah,
  type AuditFinding,
  type DeterministicSummary,
  type FindingType,
} from "@/lib/domain/types";
import { PMK37_THRESHOLD_IDR } from "@/lib/rules/audit-rules";

export interface FindingsAndRadarViewProps {
  summary: DeterministicSummary;
  findings: AuditFinding[];
  onInspectEvidence?: (finding: AuditFinding) => void;
  hideSummaryAndRadar?: boolean;
}

const RADAR_MAX_SCALE_IDR = 600_000_000;

type FilterOption = "ALL" | FindingType;

const FILTER_LABELS: Array<{ key: FilterOption; label: string }> = [
  { key: "ALL", label: "Semua" },
  { key: "ADMIN_DISCOUNT_MISSING", label: "Admin UMKM" },
  { key: "COD_RETURN_OVERCHARGE", label: "Retur COD" },
  { key: "SHIPPING_DISCREPANCY", label: "Selisih Ongkir" },
  { key: "MARGIN_EROSION", label: "Erosi Margin" },
];

const FINDING_META: Record<
  FindingType,
  { label: string; badgeClass: string; Icon: typeof ShieldAlert }
> = {
  ADMIN_DISCOUNT_MISSING: {
    label: "Diskon Admin UMKM",
    badgeClass: "bg-lime text-ink",
    Icon: ShieldAlert,
  },
  COD_RETURN_OVERCHARGE: {
    label: "Retur COD",
    badgeClass: "bg-amber-100 text-amber-900",
    Icon: AlertTriangle,
  },
  SHIPPING_DISCREPANCY: {
    label: "Selisih Ongkir",
    badgeClass: "bg-sky-100 text-sky-900",
    Icon: Truck,
  },
  MARGIN_EROSION: {
    label: "Erosi Margin SKU",
    badgeClass: "bg-rose-100 text-rose-900",
    Icon: TrendingDown,
  },
};

export function FindingsAndRadarView({
  summary,
  findings,
  onInspectEvidence,
  hideSummaryAndRadar = false,
}: FindingsAndRadarViewProps) {
  const [activeFilter, setActiveFilter] = useState<FilterOption>("ALL");

  const filteredFindings = useMemo(() => {
    if (activeFilter === "ALL") return findings;
    return findings.filter((f) => f.finding_type === activeFilter);
  }, [activeFilter, findings]);

  const counts = useMemo(() => {
    const map: Record<FilterOption, number> = {
      ALL: findings.length,
      ADMIN_DISCOUNT_MISSING: 0,
      COD_RETURN_OVERCHARGE: 0,
      SHIPPING_DISCREPANCY: 0,
      MARGIN_EROSION: 0,
    };
    for (const f of findings) {
      map[f.finding_type] += 1;
    }
    return map;
  }, [findings]);

  const thresholdBps = Math.floor(
    (summary.ytd_total_revenue_idr * 10000) / PMK37_THRESHOLD_IDR
  );
  const markerLeftPct = Math.min(
    100,
    Math.max(
      0,
      Math.floor((summary.ytd_total_revenue_idr * 100) / RADAR_MAX_SCALE_IDR)
    )
  );

  const taxBadge =
    summary.tax_status === "EXCEEDED_THRESHOLD"
      ? {
          label: "EXCEEDED_THRESHOLD",
          text: "Melebihi Batas Rp500 Juta",
          className: "bg-rose-100 text-rose-900 border-rose-200",
        }
      : summary.tax_status === "APPROACHING_THRESHOLD"
        ? {
            label: "APPROACHING_THRESHOLD",
            text: "Mendekati Batas Rp500 Juta",
            className: "bg-amber-100 text-amber-900 border-amber-200",
          }
        : {
            label: "SAFE",
            text: "Aman di Bawah Rp400 Juta",
            className: "bg-emerald-100 text-emerald-900 border-emerald-200",
          };

  return (
    <div className="space-y-6">
      {!hideSummaryAndRadar && (
        <>
          {/* Deterministic Summary KPI Strip */}
          <section className="bg-white rounded-3xl p-6 border border-border-soft space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-ink">
              Deterministic Summary
            </h2>
            <p className="text-xs text-muted">
              Perhitungan integer Rupiah &amp; basis points (selisih float Rp0)
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-cream-soft border border-border-soft px-3 py-1 text-xs font-semibold text-charcoal">
            <Scale className="w-3.5 h-3.5" />
            {findings.length} Audit Findings
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="rounded-2xl bg-charcoal text-white p-4">
            <div className="text-[11px] uppercase tracking-wider text-zinc-400">
              Total Kebocoran
            </div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-lime">
              {formatRupiah(summary.total_leakage_idr)}
            </div>
          </div>

          <div className="rounded-2xl bg-cream/70 border border-border-soft p-4">
            <div className="text-[11px] uppercase tracking-wider text-muted">
              Admin UMKM 3/2026
            </div>
            <div className="mt-1 text-base font-bold font-mono tabular-nums text-ink">
              {formatRupiah(summary.admin_discount_leakage_idr)}
            </div>
          </div>

          <div className="rounded-2xl bg-cream/70 border border-border-soft p-4">
            <div className="text-[11px] uppercase tracking-wider text-muted">
              Retur COD
            </div>
            <div className="mt-1 text-base font-bold font-mono tabular-nums text-ink">
              {formatRupiah(summary.cod_return_leakage_idr)}
            </div>
          </div>

          <div className="rounded-2xl bg-cream/70 border border-border-soft p-4">
            <div className="text-[11px] uppercase tracking-wider text-muted">
              Selisih Ongkir
            </div>
            <div className="mt-1 text-base font-bold font-mono tabular-nums text-ink">
              {formatRupiah(summary.shipping_discrepancy_idr)}
            </div>
          </div>

          <div className="rounded-2xl bg-cream/70 border border-border-soft p-4">
            <div className="text-[11px] uppercase tracking-wider text-muted">
              SKU Margin Terkikis
            </div>
            <div className="mt-1 text-base font-bold font-mono tabular-nums text-ink">
              {summary.eroded_sku_count} SKU
            </div>
          </div>
        </div>
      </section>

      {/* PMK 37/2025 Tax Threshold Radar */}
      <section className="bg-white rounded-3xl p-6 border border-border-soft space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-ink">
              Tax Threshold Radar (PMK 37/2025)
            </h2>
            <p className="text-xs text-muted">
              Akumulasi omzet YTD sebelumnya ditambah omzet bruto Settlement Batch
              terhadap batas bebas PPh 22 Rp500.000.000
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${taxBadge.className}`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {taxBadge.text}
          </span>
        </div>

        <div className="space-y-2 pt-1">
          <div className="relative h-5 w-full rounded-full overflow-hidden flex border border-border-soft">
            <div
              className="h-full bg-emerald-200/80"
              style={{ width: "66%" }}
              title="Safe (< Rp400.000.000)"
            />
            <div
              className="h-full bg-amber-200/90 border-l border-white"
              style={{ width: "17%" }}
              title="Approaching (Rp400.000.000 – Rp500.000.000)"
            />
            <div
              className="h-full bg-rose-200/90 border-l border-white"
              style={{ width: "17%" }}
              title="Exceeded (> Rp500.000.000)"
            />
            <div
              className="absolute top-0 bottom-0 w-1 bg-charcoal shadow"
              style={{ left: `calc(${markerLeftPct}% - 2px)` }}
              aria-label={`Posisi YTD ${formatRupiah(summary.ytd_total_revenue_idr)}`}
            />
          </div>

          <div className="relative flex justify-between text-[11px] font-mono tabular-nums text-muted">
            <span>Rp0</span>
            <span className="hidden sm:inline">Rp400 Jt (Waspada)</span>
            <span className="font-semibold text-ink">Rp500 Jt (Batas PMK 37)</span>
            <span>Rp600 Jt</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-1">
          <div className="rounded-2xl bg-cream/70 border border-border-soft p-3.5">
            <div className="text-[11px] text-muted">YTD Sebelumnya</div>
            <div className="font-mono text-sm font-semibold tabular-nums text-ink">
              {formatRupiah(summary.ytd_prior_revenue_idr)}
            </div>
          </div>
          <div className="rounded-2xl bg-cream/70 border border-border-soft p-3.5">
            <div className="text-[11px] text-muted">Omzet Batch Ini</div>
            <div className="font-mono text-sm font-semibold tabular-nums text-ink">
              {formatRupiah(summary.gross_revenue_idr)}
            </div>
          </div>
          <div className="rounded-2xl bg-cream/70 border border-border-soft p-3.5">
            <div className="text-[11px] text-muted">Total YTD (% Batas)</div>
            <div className="font-mono text-sm font-bold tabular-nums text-ink">
              {formatRupiah(summary.ytd_total_revenue_idr)}{" "}
              <span className="text-xs font-normal text-muted">
                ({formatBpsPercent(thresholdBps)})
              </span>
            </div>
          </div>
          <div className="rounded-2xl bg-cream/70 border border-border-soft p-3.5">
            <div className="text-[11px] text-muted">
              Estimasi PPh 22 (0,5% / 50 bps)
            </div>
            <div className="font-mono text-sm font-bold tabular-nums text-ink">
              {formatRupiah(summary.estimated_pph22_idr)}
            </div>
          </div>
        </div>
      </section>
        </>
      )}

      {/* Audit Findings List */}
      <section className="bg-white rounded-3xl p-6 border border-border-soft space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-ink">
              Daftar Audit Findings
            </h2>
            <p className="text-xs text-muted">
              Rincian temuan deterministik beserta referensi regulasi &amp; bukti
              timbang
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {FILTER_LABELS.map(({ key, label }) => {
              const active = activeFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveFilter(key)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? "bg-charcoal text-lime"
                      : "bg-cream-soft text-charcoal hover:bg-border-soft"
                  }`}
                >
                  {label}{" "}
                  <span className="font-mono opacity-80">{counts[key]}</span>
                </button>
              );
            })}
          </div>
        </div>

        {filteredFindings.length === 0 ? (
          <div className="rounded-2xl bg-cream/70 border border-border-soft p-5 text-sm text-muted">
            Tidak ada Audit Finding pada filter ini.
          </div>
        ) : (
          <div className="divide-y divide-border-soft/80">
            {filteredFindings.map((finding) => {
              const meta = FINDING_META[finding.finding_type];
              const Icon = meta.Icon;
              const details = finding.details ?? {};
              const orderId = details.order_id ? String(details.order_id) : null;
              const skuCode = details.sku_code ? String(details.sku_code) : null;
              const tracking = details.tracking_number
                ? String(details.tracking_number)
                : null;
              const source = details.source ? String(details.source) : null;
              const cogsEstimated = Boolean(details.cogs_estimated);
              const billedGram =
                typeof details.billed_weight_gram === "number"
                  ? details.billed_weight_gram
                  : null;
              const actualGram =
                typeof details.actual_weight_gram === "number"
                  ? details.actual_weight_gram
                  : null;
              const currentMarginBps =
                typeof details.current_margin_bps === "number"
                  ? details.current_margin_bps
                  : null;
              const projectedMarginBps =
                typeof details.projected_margin_bps === "number"
                  ? details.projected_margin_bps
                  : null;

              return (
                <article
                  key={finding.id}
                  className="py-4 first:pt-1 last:pb-1 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                      >
                        <Icon className="w-3 h-3" />
                        {meta.label}
                      </span>
                      {finding.regulation_ref && (
                        <span className="rounded-full bg-cream-soft border border-border-soft px-2.5 py-0.5 text-[11px] font-medium text-charcoal">
                          {finding.regulation_ref}
                        </span>
                      )}
                      {source === "local_fallback" && (
                        <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-mono font-semibold text-amber-800">
                          local_fallback
                        </span>
                      )}
                      {source === "biteship_live" && (
                        <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-mono font-semibold text-emerald-800">
                          biteship_live
                        </span>
                      )}
                      {cogsEstimated && (
                        <span className="rounded-full bg-zinc-100 border border-zinc-200 px-2 py-0.5 text-[10px] font-mono font-semibold text-zinc-700">
                          cogs_estimated
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted font-mono">
                      {orderId && (
                        <span>
                          Order: <strong className="text-ink">{orderId}</strong>
                        </span>
                      )}
                      {skuCode && (
                        <span>
                          SKU: <strong className="text-ink">{skuCode}</strong>
                        </span>
                      )}
                      {tracking && (
                        <span>
                          Resi: <strong className="text-ink">{tracking}</strong>
                        </span>
                      )}
                      {billedGram !== null && actualGram !== null && (
                        <span>
                          Berat: {billedGram}g ditagih vs{" "}
                          <strong className="text-ink">{actualGram}g</strong>{" "}
                          aktual
                        </span>
                      )}
                      {currentMarginBps !== null &&
                        projectedMarginBps !== null && (
                          <span>
                            Margin: {formatBpsPercent(currentMarginBps)} →{" "}
                            <strong className="text-emerald-700">
                              {formatBpsPercent(projectedMarginBps)}
                            </strong>
                          </span>
                        )}
                    </div>

                    {onInspectEvidence &&
                      finding.finding_type === "SHIPPING_DISCREPANCY" && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => onInspectEvidence(finding)}
                            className="inline-flex items-center gap-1.5 rounded-full bg-charcoal hover:bg-charcoal-deep text-lime px-3 py-1.5 text-[11px] font-bold transition cursor-pointer min-h-[34px]"
                          >
                            <Camera className="w-3.5 h-3.5" />
                            Lihat Bukti Foto
                          </button>
                        </div>
                      )}
                  </div>

                  <div className="grid grid-cols-3 gap-4 shrink-0 text-right font-mono text-xs tabular-nums">
                    <div>
                      <div className="font-sans text-[10px] uppercase tracking-wider text-muted">
                        {finding.finding_type === "MARGIN_EROSION"
                          ? "Harga Saat Ini"
                          : "Aktual"}
                      </div>
                      <div className="font-medium text-ink">
                        {formatRupiah(finding.actual_amount_idr)}
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-[10px] uppercase tracking-wider text-muted">
                        {finding.finding_type === "MARGIN_EROSION"
                          ? "Rekomendasi"
                          : "Seharusnya"}
                      </div>
                      <div className="font-medium text-charcoal">
                        {formatRupiah(finding.expected_amount_idr)}
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-[10px] uppercase tracking-wider text-muted">
                        {finding.finding_type === "MARGIN_EROSION"
                          ? "Kenaikan"
                          : "Selisih"}
                      </div>
                      <div className="font-bold text-rose-700">
                        {formatRupiah(finding.discrepancy_idr)}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
