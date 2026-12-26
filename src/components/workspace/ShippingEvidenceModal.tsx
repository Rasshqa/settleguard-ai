"use client";

import { useEffect, useRef } from "react";
import { AnimatePresence, m } from "framer-motion";
import { Camera, MapPin, Scale, ShieldCheck, Truck, X } from "lucide-react";
import { EASE_OUT_EXPO } from "@/components/landing/LandingMotionProvider";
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
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!finding) return;
    const prevActive = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === "Tab" && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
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

  const details = finding?.details ?? {};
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

  const confidencePct = Math.round(
    Math.min(1, Math.max(0, Number(finding?.confidence_score ?? 0.95))) * 100
  );

  return (
    <AnimatePresence>
      {finding && (
        <m.div
          key="shipping-evidence-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal-deep/75 p-4 backdrop-blur-sm sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shipping-evidence-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <m.div
            ref={dialogRef}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            className="relative max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-border-soft bg-cream text-ink shadow-2xl"
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-border-soft bg-cream px-5 py-4 sm:px-6">
              <div className="min-w-0 space-y-1">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-charcoal">
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  Foto Resi &amp; Timbangan
                </span>
                <h2
                  id="shipping-evidence-modal-title"
                  className="text-lg font-extrabold tracking-tight text-ink sm:text-xl"
                >
                  Perbandingan berat paket &amp; ongkir
                </h2>
                <p className="font-mono text-xs text-muted">
                  Pesanan: <strong className="text-ink">{orderId}</strong> · Resi:{" "}
                  <strong className="text-ink">{trackingNumber}</strong>
                </p>
              </div>

              <button
                ref={closeButtonRef}
                type="button"
                onClick={onClose}
                aria-label="Tutup foto bukti"
                className="inline-flex h-11 min-h-[44px] w-11 min-w-[44px] shrink-0 items-center justify-center rounded-full border border-border-soft bg-white text-charcoal transition hover:bg-cream-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-6 p-5 sm:p-6 md:grid-cols-2">
              <div className="space-y-2.5">
                <div className="flex min-h-[240px] items-center justify-center overflow-hidden rounded-2xl bg-charcoal-deep">
                  {imageUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={imageUrl}
                      alt={`Foto resi dan timbangan untuk nomor resi ${trackingNumber}`}
                      width={800}
                      height={600}
                      className="h-auto max-h-[360px] w-full object-contain"
                    />
                  ) : (
                    <div className="space-y-2 p-6 text-center text-xs text-zinc-300">
                      <Camera
                        className="mx-auto h-8 w-8 text-zinc-400"
                        aria-hidden="true"
                      />
                      <p>
                        Belum ada foto resi terlampir pada pesanan ini.
                      </p>
                    </div>
                  )}
                </div>
                <p className="inline-flex items-center gap-1.5 text-xs text-muted">
                  <ShieldCheck
                    className="h-3.5 w-3.5 text-ink"
                    aria-hidden="true"
                  />
                  Tingkat kecocokan bacaan:{" "}
                  <strong className="font-mono text-ink">
                    {confidencePct}%
                  </strong>
                </p>
              </div>

              <div className="space-y-5">
                <div className="space-y-2.5 border-b border-border-soft pb-4">
                  <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-charcoal uppercase">
                    <Truck className="h-4 w-4" aria-hidden="true" />
                    Rute Pengiriman
                  </div>
                  <dl className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <dt className="text-muted">Kurir</dt>
                      <dd className="mt-0.5 font-mono font-bold text-ink uppercase">
                        {courier}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">Nomor Resi</dt>
                      <dd className="mt-0.5 break-all font-mono font-semibold text-ink">
                        {trackingNumber}
                      </dd>
                    </div>
                    <div className="col-span-2 flex items-center gap-2 text-xs font-medium text-ink">
                      <MapPin
                        className="h-4 w-4 shrink-0 text-charcoal"
                        aria-hidden="true"
                      />
                      <span>
                        {originCity} ke {destinationCity}
                      </span>
                    </div>
                  </dl>
                </div>

                <div className="space-y-3 border-b border-border-soft pb-4">
                  <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-charcoal uppercase">
                    <Scale className="h-4 w-4" aria-hidden="true" />
                    Perbandingan Berat
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-[11px] font-semibold text-muted">
                        Berat asli
                      </p>
                      <p className="mt-0.5 font-mono text-xl font-bold text-ink tabular-nums">
                        {actualWeightGram !== null ? `${actualWeightGram} g` : "-"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold text-muted">
                        Berat ditagih
                      </p>
                      <p className="mt-0.5 font-mono text-xl font-bold text-danger tabular-nums">
                        {billedWeightGram !== null ? `${billedWeightGram} g` : "-"}
                      </p>
                    </div>
                  </div>
                  {weightDelta !== null && (
                    <p className="text-xs text-charcoal">
                      Selisih berat:{" "}
                      <strong className="font-mono text-danger">
                        {weightDelta > 0 ? `+${weightDelta}` : weightDelta} g
                      </strong>
                    </p>
                  )}
                </div>

                <div className="space-y-3 rounded-2xl bg-charcoal p-4 text-white">
                  <div className="grid grid-cols-2 gap-3 font-mono tabular-nums">
                    <div>
                      <div className="font-sans text-[11px] text-zinc-300">
                        Ongkir seharusnya
                      </div>
                      <div className="mt-0.5 text-sm font-bold text-white sm:text-base">
                        {formatRupiah(finding.expected_amount_idr)}
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-[11px] text-zinc-300">
                        Ongkir ditagih
                      </div>
                      <div className="mt-0.5 text-sm font-bold text-zinc-200 sm:text-base">
                        {formatRupiah(finding.actual_amount_idr)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-white/15 pt-2.5">
                    <span className="text-xs text-zinc-300">
                      Selisih bisa diklaim
                    </span>
                    <span className="font-mono text-base font-extrabold text-lime tabular-nums sm:text-lg">
                      {formatRupiah(finding.discrepancy_idr)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  );
}
