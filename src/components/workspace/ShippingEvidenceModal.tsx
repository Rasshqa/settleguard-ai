"use client";

import { useEffect, useRef } from "react";
import {
  Camera,
  MapPin,
  Scale,
  ShieldCheck,
  Truck,
  X,
} from "lucide-react";
import {
  formatRupiah,
  type AuditFinding,
  type SettlementTransaction,
} from "@/lib/domain/types";

export interface ShippingEvidenceModalProps {
  finding: AuditFinding | null;
  transaction?: SettlementTransaction | null;
  onClose: () => void;
}

function toIntOrNull(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.trunc(value);
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
  }
  return null;
}

export function ShippingEvidenceModal({
  finding,
  transaction,
  onClose,
}: ShippingEvidenceModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!finding) return;
    const prevActive = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
      prevActive?.focus?.();
    };
  }, [finding, onClose]);

  if (!finding) return null;

  const details = finding.details ?? {};
  const imageUrl =
    (typeof details.evidence_image_url === "string" &&
      details.evidence_image_url.trim()) ||
    transaction?.evidence_image_url ||
    null;

  const orderId =
    (typeof details.order_id === "string" && details.order_id) ||
    transaction?.order_id ||
    "-";
  const trackingNumber =
    (typeof details.tracking_number === "string" && details.tracking_number) ||
    transaction?.tracking_number ||
    "-";
  const courier =
    (typeof details.courier === "string" && details.courier) ||
    transaction?.courier ||
    "Kurir Reguler";
  const originCity =
    (typeof details.origin_city === "string" && details.origin_city) ||
    transaction?.origin_city ||
    "-";
  const destinationCity =
    (typeof details.destination_city === "string" &&
      details.destination_city) ||
    transaction?.destination_city ||
    "-";
  const billedWeightGram =
    toIntOrNull(details.billed_weight_gram) ??
    transaction?.billed_weight_gram ??
    null;
  const actualWeightGram = toIntOrNull(details.actual_weight_gram);
  const weightDelta =
    billedWeightGram !== null && actualWeightGram !== null
      ? billedWeightGram - actualWeightGram
      : null;

  const source = typeof details.source === "string" ? details.source : "local_fallback";
  const isLive = source === "biteship_live";
  const visionSource =
    typeof details.vision_source === "string" ? details.vision_source : null;
  const confidencePct = Math.round(
    Math.min(1, Math.max(0, Number(finding.confidence_score ?? 0.95))) * 100
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-charcoal-deep/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shipping-evidence-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl bg-cream text-ink border border-border-soft shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-border-soft bg-cream/95 backdrop-blur px-5 sm:px-6 py-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-charcoal text-lime px-2.5 py-0.5 text-[11px] font-bold">
                <Camera className="w-3.5 h-3.5" />
                Shipping Evidence
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                  isLive
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-amber-50 border-amber-200 text-amber-900"
                }`}
              >
                {isLive ? "Biteship Live" : "Local Fallback"}
              </span>
            </div>
            <h2
              id="shipping-evidence-modal-title"
              className="text-lg sm:text-xl font-extrabold tracking-tight text-ink"
            >
              Inspeksi Bukti Timbang &amp; Selisih Ongkir
            </h2>
            <p className="font-mono text-xs text-muted">
              Order: <strong className="text-ink">{orderId}</strong> · Resi:{" "}
              <strong className="text-ink">{trackingNumber}</strong>
            </p>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Tutup modal bukti foto"
            className="inline-flex items-center justify-center w-10 h-10 rounded-full border border-border-soft bg-white hover:bg-cream-soft text-charcoal transition shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Evidence photo preview */}
          <div className="space-y-2.5">
            <div className="rounded-2xl border border-border-soft bg-charcoal-deep overflow-hidden flex items-center justify-center min-h-[240px]">
              {imageUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={imageUrl}
                  alt={`Bukti timbang resi ${trackingNumber}`}
                  className="w-full h-auto max-h-[360px] object-contain"
                />
              ) : (
                <div className="p-6 text-center text-xs text-zinc-400 space-y-2">
                  <Camera className="w-8 h-8 mx-auto text-zinc-500" />
                  <p>Gambar bukti timbang belum terlampir pada transaksi ini.</p>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-muted">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Confidence: <strong className="text-ink">{confidencePct}%</strong>
              </span>
              {visionSource && <span>Vision: {visionSource}</span>}
            </div>
          </div>

          {/* Extracted comparison */}
          <div className="space-y-4">
            <div className="rounded-2xl bg-white border border-border-soft p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-charcoal">
                <Truck className="w-4 h-4" />
                Metadata Pengiriman
              </div>
              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-muted">Kurir</dt>
                  <dd className="font-mono font-bold text-ink mt-0.5 uppercase">
                    {courier}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Nomor Resi</dt>
                  <dd className="font-mono font-semibold text-ink mt-0.5 break-all">
                    {trackingNumber}
                  </dd>
                </div>
                <div className="col-span-2 flex items-center gap-2 rounded-xl bg-cream/70 border border-border-soft px-3 py-2">
                  <MapPin className="w-4 h-4 text-charcoal shrink-0" />
                  <span className="text-xs font-medium text-ink">
                    {originCity} <span className="text-muted mx-1">→</span>{" "}
                    {destinationCity}
                  </span>
                </div>
              </dl>
            </div>

            <div className="rounded-2xl bg-white border border-border-soft p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-charcoal">
                <Scale className="w-4 h-4" />
                Berat Aktual vs Ditagih
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-emerald-800 font-semibold">
                    Aktual (Ekstraksi)
                  </div>
                  <div className="font-mono text-lg font-bold tabular-nums text-emerald-950 mt-0.5">
                    {actualWeightGram !== null ? `${actualWeightGram} g` : "-"}
                  </div>
                </div>
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-rose-800 font-semibold">
                    Ditagih Platform
                  </div>
                  <div className="font-mono text-lg font-bold tabular-nums text-rose-950 mt-0.5">
                    {billedWeightGram !== null ? `${billedWeightGram} g` : "-"}
                  </div>
                </div>
              </div>
              {weightDelta !== null && (
                <p className="text-xs text-muted">
                  Selisih berat:{" "}
                  <strong className="font-mono text-rose-700">
                    {weightDelta > 0 ? `+${weightDelta}` : weightDelta} g
                  </strong>
                </p>
              )}
            </div>

            <div className="rounded-2xl bg-charcoal text-white p-4 space-y-3">
              <div className="grid grid-cols-2 gap-3 font-mono tabular-nums">
                <div>
                  <div className="font-sans text-[10px] uppercase tracking-wider text-zinc-400">
                    Ongkir Seharusnya
                  </div>
                  <div className="text-sm sm:text-base font-bold text-white mt-0.5">
                    {formatRupiah(finding.expected_amount_idr)}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[10px] uppercase tracking-wider text-zinc-400">
                    Ongkir Ditagih
                  </div>
                  <div className="text-sm sm:text-base font-bold text-zinc-200 mt-0.5">
                    {formatRupiah(finding.actual_amount_idr)}
                  </div>
                </div>
              </div>
              <div className="border-t border-white/10 pt-2.5 flex items-center justify-between gap-2">
                <span className="text-xs text-zinc-300">Selisih Klaim</span>
                <span className="font-mono text-base sm:text-lg font-extrabold tabular-nums text-lime">
                  {formatRupiah(finding.discrepancy_idr)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
