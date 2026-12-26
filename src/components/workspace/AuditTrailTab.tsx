"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, m } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  Calculator,
  ChevronDown,
  ChevronRight,
  Cpu,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { EASE_OUT_EXPO } from "@/components/landing/LandingMotionProvider";
import type { AuditChainVerificationResult } from "@/lib/audit/hash-chain";
import type { AuditActor, AuditLogEntry } from "@/lib/domain/types";

interface AuditTrailTabProps {
  batchId: string;
  initialLogs?: AuditLogEntry[];
}

const ACTOR_META: Record<
  AuditActor,
  { label: string; className: string; Icon: typeof Cpu }
> = {
  AGENT_NODE: {
    label: "Sistem",
    className: "bg-cream-soft text-charcoal border-border-soft",
    Icon: Cpu,
  },
  DETERMINISTIC_TOOL: {
    label: "Kalkulator",
    className: "bg-charcoal text-lime border-charcoal",
    Icon: Calculator,
  },
  HUMAN_USER: {
    label: "Anda",
    className: "bg-lime text-ink border-lime-hover",
    Icon: UserCheck,
  },
};

function formatActionLabel(actionType: string): string {
  const labels: Record<string, string> = {
    BATCH_CREATED: "Sesi pengecekan dibuat",
    SCHEMA_NORMALIZED: "Format kolom laporan dibaca",
    SHIPPING_FORENSICS_CHECK: "Pemeriksaan ongkir dan foto resi",
    DETERMINISTIC_AUDIT_COMPLETED: "Perhitungan selisih selesai",
    NEURO_SYMBOLIC_VERIFIER_RETRY: "Pemeriksaan ulang angka draf",
    NEURO_SYMBOLIC_VERIFIED: "Angka draf terverifikasi (selisih Rp0)",
    GATE_1_DISPUTE_RESOLVED: "Keputusan Surat Klaim disimpan",
    GATE_2_TAX_PMK37_RESOLVED: "Keputusan Surat Pajak disimpan",
    GATE_3_SKU_PRICING_RESOLVED: "Keputusan Harga Produk disimpan",
  };
  return labels[actionType] ?? actionType.replace(/_/g, " ").toLowerCase();
}

function truncateHash(hash: string): string {
  if (!hash || hash === "GENESIS") {
    return "AWAL";
  }
  if (hash.length <= 16) {
    return hash;
  }
  return `${hash.slice(0, 8)}…${hash.slice(-6)}`;
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
}

export function AuditTrailTab({ batchId, initialLogs }: AuditTrailTabProps) {
  const [entries, setEntries] = useState<AuditLogEntry[]>(initialLogs ?? []);
  const [loadingLogs, setLoadingLogs] = useState<boolean>(
    initialLogs === undefined
  );
  const [verifying, setVerifying] = useState<boolean>(false);
  const [verification, setVerification] =
    useState<AuditChainVerificationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedSeqs, setExpandedSeqs] = useState<Record<number, boolean>>({});

  const fetchLogs = useCallback(async () => {
    setLoadingLogs(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/v1/audit-logs?batch_id=${encodeURIComponent(batchId)}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Riwayat belum berhasil dimuat.");
      }
      setEntries(Array.isArray(data.entries) ? data.entries : []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Riwayat belum berhasil dimuat."
      );
    } finally {
      setLoadingLogs(false);
    }
  }, [batchId]);

  useEffect(() => {
    if (initialLogs !== undefined) {
      return;
    }
    let cancelled = false;

    async function loadInitial() {
      setLoadingLogs(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/v1/audit-logs?batch_id=${encodeURIComponent(batchId)}`,
          { cache: "no-store" }
        );
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || "Riwayat belum berhasil dimuat.");
        }
        if (!cancelled) {
          setEntries(Array.isArray(data.entries) ? data.entries : []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Riwayat belum berhasil dimuat."
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingLogs(false);
        }
      }
    }

    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, [batchId, initialLogs]);

  async function handleVerify() {
    setVerifying(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/v1/audit-logs/verify?batch_id=${encodeURIComponent(batchId)}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Gagal memeriksa keaslian riwayat.");
      }
      setVerification(data as AuditChainVerificationResult);
      void fetchLogs();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal memeriksa keaslian riwayat."
      );
    } finally {
      setVerifying(false);
    }
  }

  function toggleExpand(batchSeq: number) {
    setExpandedSeqs((prev) => ({ ...prev, [batchSeq]: !prev[batchSeq] }));
  }

  return (
    <section aria-label="Riwayat Verifikasi" className="space-y-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-lg font-bold text-ink">
            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <h2>Riwayat Verifikasi Anti-Diubah</h2>
            <span className="font-mono text-xs font-semibold text-muted tabular-nums">
              · {entries.length} catatan
            </span>
          </div>
          <p className="text-xs text-muted sm:text-sm">
            Setiap perhitungan dan persetujuan Anda dicatat berurutan dengan
            kode pengaman agar tidak dapat diubah diam-diam.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchLogs()}
            disabled={loadingLogs || verifying}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border-soft bg-white px-4 text-xs font-semibold text-charcoal transition-colors hover:bg-cream-soft disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingLogs ? "motion-safe:animate-spin" : ""}`}
              aria-hidden="true"
            />
            Muat Ulang
          </button>

          <button
            type="button"
            onClick={() => void handleVerify()}
            disabled={verifying}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-charcoal px-4 text-xs font-bold text-lime transition-colors hover:bg-charcoal-deep disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal focus-visible:ring-offset-2"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            {verifying ? "Memeriksa..." : "Cek Keaslian Riwayat"}
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {error && (
          <m.div
            key="audit-error"
            role="alert"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            className="flex items-start gap-2.5 rounded-2xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger sm:text-sm"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-semibold">{error}</p>
              <p className="text-xs">
                Cara memperbaiki: tekan tombol Muat Ulang di atas untuk mencoba
                kembali.
              </p>
            </div>
          </m.div>
        )}

        {verification && verification.valid && (
          <m.div
            key="audit-valid"
            role="status"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
            className="flex flex-col justify-between gap-2 rounded-2xl bg-charcoal px-5 py-4 text-white sm:flex-row sm:items-center"
          >
            <div className="flex items-center gap-3">
              <ShieldCheck
                className="h-5 w-5 shrink-0 text-lime"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-bold text-lime">
                  Semua catatan asli dan utuh
                </p>
                <p className="text-xs text-zinc-300">
                  {verification.checked_count} catatan diperiksa berurutan tanpa
                  ada satu pun yang berubah.
                </p>
              </div>
            </div>
            <span className="self-start rounded-full bg-lime px-3 py-1 font-mono text-[11px] font-bold text-ink uppercase sm:self-center">
              UTUH
            </span>
          </m.div>
        )}

        {verification && !verification.valid && (
          <m.div
            key="audit-tampered"
            role="alert"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
            className="space-y-2 rounded-2xl border border-danger/40 bg-danger-soft px-5 py-4 text-danger"
          >
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
                <div>
                  <p className="text-sm font-bold">
                    Terdeteksi perubahan pada catatan #{verification.broken_at_seq}
                  </p>
                  <p className="text-xs">
                    {verification.reason ||
                      "Kode pengaman tidak cocok dengan isi catatan yang tersimpan."}
                  </p>
                </div>
              </div>
              <span className="self-start rounded-full bg-danger px-3 py-1 font-mono text-[11px] font-bold text-white uppercase sm:self-center">
                BERUBAH
              </span>
            </div>
          </m.div>
        )}
      </AnimatePresence>

      {loadingLogs && entries.length === 0 ? (
        <div
          className="space-y-3"
          aria-live="polite"
          aria-label="Memuat riwayat verifikasi"
        >
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="space-y-2.5 border-b border-border-soft py-4 motion-safe:animate-pulse"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <div className="h-5 w-10 rounded-md bg-cream-soft" />
                  <div className="h-5 w-24 rounded-full bg-cream-soft" />
                  <div className="h-4 w-36 rounded bg-cream-soft" />
                </div>
                <div className="h-4 w-24 rounded bg-cream-soft" />
              </div>
              <div className="h-5 w-48 rounded-md bg-cream-soft" />
            </div>
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="space-y-3 border-y border-border-soft py-8 text-sm text-muted">
          <p className="font-bold text-ink">Belum ada catatan verifikasi.</p>
          <p>
            Catatan akan muncul otomatis begitu sistem selesai menghitung atau
            saat Anda menyetujui salah satu langkah.
          </p>
          <button
            type="button"
            onClick={() => void fetchLogs()}
            className="inline-flex min-h-[44px] items-center rounded-full border border-charcoal/25 bg-white px-4 text-xs font-bold text-ink transition-colors hover:bg-cream-soft"
          >
            Muat Ulang Riwayat
          </button>
        </div>
      ) : (
        <ol className="divide-y divide-border-soft border-t border-border-soft">
          {entries.map((entry) => {
            const actorInfo = ACTOR_META[entry.actor] ?? {
              label: entry.actor,
              className: "bg-cream-soft text-charcoal border-border-soft",
              Icon: Cpu,
            };
            const ActorIcon = actorInfo.Icon;
            const isExpanded = Boolean(expandedSeqs[entry.batch_seq]);
            const isBroken =
              verification !== null &&
              !verification.valid &&
              verification.broken_at_seq === entry.batch_seq;

            return (
              <li
                key={`${entry.batch_id}-${entry.batch_seq}`}
                className={`py-4 ${isBroken ? "bg-danger-soft/70 px-3 rounded-xl" : ""}`}
              >
                <div className="flex flex-col justify-between gap-2 lg:flex-row lg:items-center">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center justify-center rounded-md px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${
                        isBroken
                          ? "bg-danger text-white"
                          : "bg-charcoal text-white"
                      }`}
                    >
                      #{entry.batch_seq}
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${actorInfo.className}`}
                    >
                      <ActorIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                      {actorInfo.label}
                    </span>

                    <span className="break-words text-xs font-bold text-ink sm:text-sm">
                      {formatActionLabel(entry.action_type)}
                    </span>
                  </div>

                  <time
                    dateTime={entry.created_at}
                    className="shrink-0 font-mono text-[11px] text-muted tabular-nums"
                  >
                    {formatTimestamp(entry.created_at)}
                  </time>
                </div>

                <div className="mt-2.5 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-charcoal">
                    <span
                      title={entry.prev_hash}
                      className="rounded-md bg-cream-soft px-2 py-0.5"
                    >
                      {truncateHash(entry.prev_hash)}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                    <span
                      title={entry.curr_hash}
                      className={`rounded-md px-2 py-0.5 font-semibold ${
                        isBroken
                          ? "bg-danger/15 text-danger"
                          : "bg-lime/50 text-ink"
                      }`}
                    >
                      {truncateHash(entry.curr_hash)}
                    </span>
                  </div>

                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggleExpand(entry.batch_seq)}
                    className="inline-flex min-h-[44px] items-center gap-1 self-start rounded-full px-2 text-xs font-semibold text-charcoal transition-colors hover:bg-cream-soft hover:text-ink sm:self-center"
                  >
                    {isExpanded ? (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {isExpanded ? "Sembunyikan rincian" : "Lihat rincian"}
                  </button>
                </div>

                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <m.pre
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                      className="mt-2 overflow-x-auto rounded-2xl bg-charcoal p-4 font-mono text-[11px] leading-relaxed text-zinc-100"
                    >
                      {JSON.stringify(entry.payload, null, 2)}
                    </m.pre>
                  )}
                </AnimatePresence>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
