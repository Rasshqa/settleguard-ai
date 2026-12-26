"use client";

import { useMemo, useState } from "react";
import { m } from "framer-motion";
import {
  AlertTriangle,
  Camera,
  ShieldAlert,
  TrendingDown,
  Truck,
} from "lucide-react";
import { EASE_OUT_EXPO } from "@/components/landing/LandingMotionProvider";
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
  { key: "ADMIN_DISCOUNT_MISSING", label: "Admin" },
  { key: "COD_RETURN_OVERCHARGE", label: "Retur COD" },
  { key: "SHIPPING_DISCREPANCY", label: "Ongkir" },
  { key: "MARGIN_EROSION", label: "Untung Tipis" },
];

const FINDING_META: Record<
  FindingType,
  { label: string; badgeClass: string; Icon: typeof ShieldAlert }
> = {
  ADMIN_DISCOUNT_MISSING: {
    label: "Potongan Admin Kelebihan",
    badgeClass: "bg-lime text-ink",
    Icon: ShieldAlert,
  },
  COD_RETURN_OVERCHARGE: {
    label: "Ongkir Retur COD",
    badgeClass: "bg-charcoal text-white",
    Icon: AlertTriangle,
  },
  SHIPPING_DISCREPANCY: {
    label: "Selisih Berat Ongkir",
    badgeClass: "bg-cream-soft text-ink border border-charcoal/20",
    Icon: Truck,
  },
  MARGIN_EROSION: {
    label: "Untung Produk Tipis",
    badgeClass: "bg-danger-soft text-danger border border-danger/30",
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

  return (
    <div className="space-y-8">
      {!hideSummaryAndRadar && (
        <section className="space-y-4 border-b border-border-soft pb-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-ink">
                Pantauan batas pajak Rp500 juta
              </h2>
              <p className="text-xs text-muted">
                Omzet tahun ini ditambah laporan ini dibandingkan batas bebas
                pajak UMKM.
              </p>
            </div>
            <span className="font-mono text-sm font-bold text-ink tabular-nums">
              {formatBpsPercent(thresholdBps)}
            </span>
          </div>

          <div className="relative h-3 w-full overflow-hidden rounded-full bg-cream-soft">
            <div
              className={`h-full rounded-full ${
                summary.tax_status === "EXCEEDED_THRESHOLD"
                  ? "bg-danger"
                  : "bg-charcoal"
              }`}
              style={{ width: `${markerLeftPct}%` }}
            />
          </div>
          <div className="flex justify-between font-mono text-[11px] text-muted tabular-nums">
            <span>Rp0</span>
            <span>Batas Rp500.000.000</span>
            <span>Rp600 Jt</span>
          </div>
        </section>
      )}

      <section className="space-y-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-bold text-ink">Daftar temuan selisih</h2>
            <p className="text-xs text-muted sm:text-sm">
              Rincian setiap pesanan yang terdeteksi kelebihan potong atau
              untung terlalu tipis.
            </p>
          </div>
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Filter jenis temuan"
          >
            {FILTER_LABELS.map(({ key, label }) => {
              const active = activeFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setActiveFilter(key)}
                  className={`relative min-h-[44px] rounded-full px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal ${
                    active
                      ? "text-lime"
                      : "bg-cream-soft text-charcoal hover:bg-border-soft"
                  }`}
                >
                  {active && (
                    <m.span
                      layoutId="findings-filter-pill"
                      transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full bg-charcoal"
                    />
                  )}
                  <span className="relative z-10">
                    {label}{" "}
                    <span className="font-mono opacity-85">{counts[key]}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {filteredFindings.length === 0 ? (
          <div className="flex flex-col justify-between gap-3 border-y border-border-soft py-8 text-sm text-muted sm:flex-row sm:items-center">
            <div className="space-y-1">
              <p className="font-bold text-ink">
                Tidak ada temuan pada pilihan ini.
              </p>
              <p>
                {activeFilter === "ALL"
                  ? "Laporan ini belum memiliki temuan selisih, atau masih menunggu proses hitung selesai."
                  : `Tidak ada temuan kategori ${FILTER_LABELS.find((f) => f.key === activeFilter)?.label}.`}
              </p>
            </div>
            {activeFilter !== "ALL" && (
              <button
                type="button"
                onClick={() => setActiveFilter("ALL")}
                className="inline-flex min-h-[44px] shrink-0 items-center self-start rounded-full bg-charcoal px-4 text-xs font-bold text-lime transition-colors hover:bg-charcoal-deep sm:self-auto"
              >
                Tampilkan Semua Temuan
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-border-soft border-t border-border-soft">
            {filteredFindings.map((finding) => {
              const meta = FINDING_META[finding.finding_type];
              const Icon = meta.Icon;
              const details = finding.details ?? {};
              const orderId = details.order_id ? String(details.order_id) : null;
              const skuCode = details.sku_code ? String(details.sku_code) : null;
              const tracking = details.tracking_number
                ? String(details.tracking_number)
                : null;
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
                <m.article
                  key={finding.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                  className="flex flex-col justify-between gap-4 py-5 lg:flex-row lg:items-center"
                >
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}
                      >
                        <Icon className="h-3 w-3" aria-hidden="true" />
                        {meta.label}
                      </span>
                      {finding.regulation_ref && (
                        <span className="text-xs font-medium text-muted">
                          {finding.regulation_ref}
                        </span>
                      )}
                      {cogsEstimated && (
                        <span className="rounded-full bg-cream-soft px-2 py-0.5 text-[10px] font-semibold text-muted">
                          Modal perkiraan
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-muted">
                      {orderId && (
                        <span>
                          Pesanan: <strong className="text-ink">{orderId}</strong>
                        </span>
                      )}
                      {skuCode && (
                        <span>
                          Produk: <strong className="text-ink">{skuCode}</strong>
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
                          asli
                        </span>
                      )}
                      {currentMarginBps !== null &&
                        projectedMarginBps !== null && (
                          <span>
                            Untung: {formatBpsPercent(currentMarginBps)} ke{" "}
                            <strong className="text-ink">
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
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-charcoal px-4 text-xs font-bold text-lime transition-colors hover:bg-charcoal-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
                          >
                            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                            Lihat Foto Resi
                          </button>
                        </div>
                      )}
                  </div>

                  <div className="grid shrink-0 grid-cols-3 gap-4 text-right font-mono text-xs tabular-nums">
                    <div>
                      <div className="font-sans text-[11px] text-muted">
                        {finding.finding_type === "MARGIN_EROSION"
                          ? "Harga Kini"
                          : "Dipotong"}
                      </div>
                      <div className="font-medium text-ink">
                        {formatRupiah(finding.actual_amount_idr)}
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-[11px] text-muted">
                        {finding.finding_type === "MARGIN_EROSION"
                          ? "Saran Baru"
                          : "Seharusnya"}
                      </div>
                      <div className="font-medium text-charcoal">
                        {formatRupiah(finding.expected_amount_idr)}
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-[11px] text-muted">
                        Selisih
                      </div>
                      <div className="font-bold text-ink">
                        {formatRupiah(finding.discrepancy_idr)}
                      </div>
                    </div>
                  </div>
                </m.article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
