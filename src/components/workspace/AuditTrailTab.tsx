"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Bot,
  Calculator,
  ChevronDown,
  ChevronRight,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import type { AuditChainVerificationResult } from "@/lib/audit/hash-chain";
import type { AuditActor, AuditLogEntry } from "@/lib/domain/types";

interface AuditTrailTabProps {
  batchId: string;
  initialLogs?: AuditLogEntry[];
}

const ACTOR_META: Record<
  AuditActor,
  { label: string; className: string; Icon: typeof Bot }
> = {
  AGENT_NODE: {
    label: "AGENT_NODE",
    className: "bg-indigo-50 text-indigo-800 border-indigo-200",
    Icon: Bot,
  },
  DETERMINISTIC_TOOL: {
    label: "DETERMINISTIC_TOOL",
    className: "bg-charcoal text-lime border-charcoal",
    Icon: Calculator,
  },
  HUMAN_USER: {
    label: "HUMAN_USER",
    className: "bg-emerald-50 text-emerald-800 border-emerald-200",
    Icon: UserCheck,
  },
};

function truncateHash(hash: string): string {
  if (!hash || hash === "GENESIS") {
    return "GENESIS";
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
        throw new Error(data?.error || "Gagal memuat Audit Chain.");
      }
      setEntries(Array.isArray(data.entries) ? data.entries : []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat Audit Chain."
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
          throw new Error(data?.error || "Gagal memuat Audit Chain.");
        }
        if (!cancelled) {
          setEntries(Array.isArray(data.entries) ? data.entries : []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Gagal memuat Audit Chain."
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
        throw new Error(data?.error || "Gagal memverifikasi rantai hash.");
      }
      setVerification(data as AuditChainVerificationResult);
      // Keep displayed entries fresh alongside verification status.
      void fetchLogs();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal memverifikasi rantai hash."
      );
    } finally {
      setVerifying(false);
    }
  }

  function toggleExpand(batchSeq: number) {
    setExpandedSeqs((prev) => ({ ...prev, [batchSeq]: !prev[batchSeq] }));
  }

  return (
    <section
      aria-label="Audit Chain Trail"
      className="bg-white rounded-3xl p-6 border border-border-soft space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-charcoal font-bold text-lg">
            <Lock className="w-4 h-4 shrink-0" />
            <h2>Audit Chain (SHA-256)</h2>
            <span className="inline-flex items-center rounded-full bg-cream-soft border border-border-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-charcoal tabular-nums">
              {entries.length} entri
            </span>
          </div>
          <p className="text-xs sm:text-sm text-muted">
            Jejak audit tamper-evident terisolasi per Settlement Batch, dihitung
            berurutan dari <code className="font-mono text-charcoal">GENESIS</code>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void fetchLogs()}
            disabled={loadingLogs || verifying}
            className="inline-flex items-center gap-1.5 rounded-full border border-border-soft bg-cream hover:bg-cream-soft px-3.5 py-2 text-xs font-semibold text-charcoal transition disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loadingLogs ? "animate-spin" : ""}`}
            />
            Muat Ulang
          </button>

          <button
            type="button"
            onClick={() => void handleVerify()}
            disabled={verifying}
            className="inline-flex items-center gap-1.5 rounded-full bg-charcoal hover:bg-charcoal-deep text-lime px-4 py-2 text-xs font-bold transition disabled:opacity-60 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            {verifying ? "Memverifikasi…" : "Verifikasi Rantai Hash"}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm text-red-900"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {verification && verification.valid && (
        <div
          role="status"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3.5 text-emerald-950"
        >
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 shrink-0 text-emerald-600" />
            <div>
              <p className="text-sm font-bold">Rantai Hash Terverifikasi</p>
              <p className="text-xs text-emerald-800">
                Seluruh{" "}
                <strong className="font-mono tabular-nums">
                  {verification.checked_count}
                </strong>{" "}
                entri cocok dari <code className="font-mono">GENESIS</code> tanpa
                indikasi modifikasi.
              </p>
            </div>
          </div>
          <span className="inline-flex self-start sm:self-center rounded-full bg-emerald-600 text-white px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wide">
            VALID
          </span>
        </div>
      )}

      {verification && !verification.valid && (
        <div
          role="alert"
          className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3.5 text-red-950 space-y-2"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="w-5 h-5 shrink-0 text-red-600" />
              <div>
                <p className="text-sm font-bold">
                  Terdeteksi Manipulasi pada Entri #{verification.broken_at_seq}
                </p>
                <p className="text-xs text-red-800">
                  {verification.reason ||
                    "Hash SHA-256 tidak cocok dengan payload tersimpan."}
                </p>
              </div>
            </div>
            <span className="inline-flex self-start sm:self-center rounded-full bg-red-600 text-white px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wide">
              TAMPERED
            </span>
          </div>
          {(verification.expected_hash || verification.actual_hash) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 font-mono text-[11px]">
              <div className="rounded-xl bg-white/80 border border-red-200 px-3 py-1.5">
                <span className="text-red-700 font-sans font-semibold block text-[10px] uppercase">
                  Hash Diharapkan
                </span>
                <span className="break-all text-red-950">
                  {verification.expected_hash
                    ? truncateHash(verification.expected_hash)
                    : "-"}
                </span>
              </div>
              <div className="rounded-xl bg-white/80 border border-red-200 px-3 py-1.5">
                <span className="text-red-700 font-sans font-semibold block text-[10px] uppercase">
                  Hash Tersimpan
                </span>
                <span className="break-all text-red-950">
                  {verification.actual_hash
                    ? truncateHash(verification.actual_hash)
                    : "-"}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {loadingLogs && entries.length === 0 ? (
        <div className="rounded-2xl bg-cream/70 border border-border-soft px-5 py-8 text-center text-sm text-muted">
          Memuat entri Audit Chain…
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-2xl bg-cream/70 border border-border-soft px-5 py-6 text-sm text-muted">
          Belum ada entri <strong className="text-ink">Audit Chain</strong> pada
          Settlement Batch ini. Entri akan otomatis tercatat saat alur agen, tool
          deterministik, atau keputusan HITL Gate dijalankan.
        </div>
      ) : (
        <ol className="space-y-3">
          {entries.map((entry) => {
            const actorInfo = ACTOR_META[entry.actor] ?? {
              label: entry.actor,
              className: "bg-cream-soft text-charcoal border-border-soft",
              Icon: Bot,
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
                className={`rounded-2xl border p-4 transition ${
                  isBroken
                    ? "border-red-400 bg-red-50/70"
                    : "border-border-soft bg-cream/40"
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className={`inline-flex items-center justify-center rounded-lg px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${
                        isBroken
                          ? "bg-red-600 text-white"
                          : "bg-charcoal text-white"
                      }`}
                    >
                      #{entry.batch_seq}
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${actorInfo.className}`}
                    >
                      <ActorIcon className="w-3 h-3 shrink-0" />
                      {actorInfo.label}
                    </span>

                    <span className="font-mono text-xs font-bold text-ink break-all">
                      {entry.action_type}
                    </span>
                  </div>

                  <time
                    dateTime={entry.created_at}
                    className="font-mono text-[11px] text-muted tabular-nums shrink-0"
                  >
                    {formatTimestamp(entry.created_at)}
                  </time>
                </div>

                <div className="mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-charcoal">
                    <span
                      title={entry.prev_hash}
                      className="rounded-md bg-white border border-border-soft px-2 py-0.5"
                    >
                      {truncateHash(entry.prev_hash)}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-muted shrink-0" />
                    <span
                      title={entry.curr_hash}
                      className={`rounded-md border px-2 py-0.5 font-semibold ${
                        isBroken
                          ? "bg-red-100 border-red-300 text-red-900"
                          : "bg-lime/40 border-lime-hover text-ink"
                      }`}
                    >
                      {truncateHash(entry.curr_hash)}
                    </span>
                  </div>

                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggleExpand(entry.batch_seq)}
                    className="inline-flex items-center gap-1 self-start sm:self-center text-xs font-semibold text-charcoal hover:text-ink cursor-pointer"
                  >
                    {isExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                    {isExpanded ? "Sembunyikan Payload" : "Lihat Payload JSON"}
                  </button>
                </div>

                {isExpanded && (
                  <pre className="mt-3 overflow-x-auto rounded-xl bg-charcoal text-zinc-100 p-3.5 font-mono text-[11px] leading-relaxed">
                    {JSON.stringify(entry.payload, null, 2)}
                  </pre>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
