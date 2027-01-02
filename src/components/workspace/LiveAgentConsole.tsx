"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, m } from "framer-motion";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  PauseCircle,
  RefreshCw,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { EASE_OUT_EXPO } from "@/components/landing/LandingMotionProvider";
import type { AgentSseEvent, AgentSseEventType } from "@/lib/agent/events";
import type { AuditLogEntry, BatchStatus } from "@/lib/domain/types";
import {
  mapConsoleConnectionToAgentCoreState,
  type AgentCoreState,
  type ConsoleConnectionState,
} from "@/components/workspace/agent-core-types";

interface LiveAgentConsoleProps {
  threadId: string;
  batchId: string;
  initialStatus: BatchStatus;
  onStatusChange?: (state: AgentCoreState) => void;
  compact?: boolean;
}

const STREAM_EVENT_TYPES: AgentSseEventType[] = [
  "node_start",
  "node_complete",
  "tool_call",
  "verifier_check",
  "hitl_interrupt",
  "error",
  "waiting",
  "done",
];

const BADGE_CLASSES: Record<
  NonNullable<AgentSseEvent["badges"]>[number]["tone"],
  string
> = {
  lime: "bg-lime text-ink border-lime-hover",
  neutral: "bg-white/10 text-zinc-200 border-white/15",
  danger: "bg-danger-dark/15 text-danger-dark border-danger-dark/40",
  emerald: "bg-lime text-ink border-lime-hover",
  amber: "bg-white/10 text-zinc-200 border-white/15",
  sky: "bg-white/10 text-zinc-200 border-white/15",
  red: "bg-danger-dark/15 text-danger-dark border-danger-dark/40",
  zinc: "bg-white/10 text-zinc-200 border-white/15",
};

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
}

function mapAuditLogToEvent(entry: AuditLogEntry): AgentSseEvent {
  const payload = entry.payload ?? {};
  const badges: NonNullable<AgentSseEvent["badges"]> = [];
  let type: AgentSseEventType = "node_complete";
  let title = entry.action_type.replace(/_/g, " ");
  let message = `Tercatat di urutan #${entry.batch_seq}.`;

  if (entry.action_type === "SCHEMA_NORMALIZED") {
    type = "tool_call";
    const isHit = Boolean(payload.schema_cache_hit);
    title = isHit
      ? "Format kolom dikenali otomatis"
      : "Format kolom baru berhasil dibaca";
    message = isHit
      ? "Susunan kolom sudah pernah dikenali, jadi laporan langsung diproses."
      : "Susunan kolom berbeda dari format biasa, tetapi berhasil dipetakan otomatis.";
    badges.push(
      isHit
        ? { label: "Format Dikenali", tone: "lime" }
        : { label: "Format Baru", tone: "neutral" }
    );
  } else if (entry.action_type === "SHIPPING_FORENSICS_CHECK") {
    type = "tool_call";
    title = "Pemeriksaan ongkir dan foto resi";
    message = `Memeriksa ${String(payload.checked_count ?? 0)} lampiran foto resi terhadap tarif pengiriman.`;
    badges.push({ label: "Ongkir Dicek", tone: "neutral" });
  } else if (entry.action_type === "DETERMINISTIC_AUDIT_COMPLETED") {
    type = "tool_call";
    title = "Perhitungan selisih selesai";
    message = `Selesai memeriksa ${String(payload.total_orders ?? 0)} pesanan dengan ${String(payload.finding_count ?? 0)} temuan.`;
  } else if (entry.action_type === "NEURO_SYMBOLIC_VERIFIER_RETRY") {
    type = "verifier_check";
    title = `Pemeriksaan ulang angka #${String(payload.retry_count ?? 1)}`;
    message = "Ada angka yang belum cocok pada draf dan sedang diperbaiki ulang.";
    badges.push({ label: "Periksa Ulang", tone: "neutral" });
  } else if (entry.action_type === "NEURO_SYMBOLIC_VERIFIED") {
    type = "verifier_check";
    title = payload.verifier_fallback ? "Draf lokal · Mode cadangan" : "Angka draf sesuai perhitungan";
    message =
      "Semua nominal pada draf surat cocok dengan hasil perhitungan asli.";
    badges.push({ label: "Selisih Rp0", tone: "lime" });
  } else if (entry.actor === "HUMAN_USER") {
    badges.push({ label: "Keputusan Anda", tone: "lime" });
  }

  return {
    type,
    node: entry.action_type,
    title,
    message,
    timestamp: entry.created_at,
    badges,
    payload,
  };
}

function getEventIcon(type: AgentSseEventType) {
  switch (type) {
    case "tool_call":
      return Wrench;
    case "verifier_check":
      return ShieldCheck;
    case "hitl_interrupt":
      return PauseCircle;
    case "error":
      return AlertCircle;
    case "done":
      return CheckCircle2;
    case "node_start":
      return Cpu;
    default:
      return Activity;
  }
}

export function LiveAgentConsole({
  threadId,
  batchId,
  initialStatus,
  onStatusChange,
  compact = false,
}: LiveAgentConsoleProps) {
  const router = useRouter();
  const [events, setEvents] = useState<AgentSseEvent[]>([]);
  const [connectionState, setConnectionState] = useState<ConsoleConnectionState>(
    initialStatus === "PROCESSING"
      ? "streaming"
      : initialStatus === "COMPLETED"
        ? "completed"
        : "restored"
  );
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const refreshedRef = useRef(false);
  const hasCompletedLiveStreamRef = useRef(false);
  const [pausedGateLabel, setPausedGateLabel] = useState<string>("Langkah");

  const closeStream = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
  }, []);

  const loadHistoricalLogs = useCallback(async () => {
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/v1/audit-logs?batch_id=${encodeURIComponent(batchId)}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Gagal memuat catatan proses.");
      }
      const logs: AuditLogEntry[] = Array.isArray(data.entries)
        ? data.entries
        : [];
      const mapped = logs.map(mapAuditLogToEvent);
      if (initialStatus === "WAITING_HITL") {
        mapped.push({
          type: "hitl_interrupt",
          node: "hitl_gate_1_dispute",
          title: "Menunggu persetujuan Anda",
          message:
            "Perhitungan selesai dan tersimpan aman. Silakan tinjau langkah yang aktif.",
          timestamp:
            logs.length > 0
              ? logs[logs.length - 1].created_at
              : new Date().toISOString(),
          badges: [{ label: "Menunggu Anda", tone: "lime" }],
        });
      }
      setEvents(mapped);
      setConnectionState(
        initialStatus === "COMPLETED" ? "completed" : "restored"
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal memuat catatan proses."
      );
      setConnectionState("error");
    }
  }, [batchId, initialStatus]);

  const startStream = useCallback(() => {
    closeStream();
    refreshedRef.current = false;
    hasCompletedLiveStreamRef.current = false;
    setPausedGateLabel("Langkah");
    setErrorMsg(null);
    setEvents([]);
    setConnectionState("streaming");

    const es = new EventSource(
      `/api/v1/audits/${encodeURIComponent(threadId)}/stream`
    );
    eventSourceRef.current = es;

    const refreshStatus = () => {
      if (refreshedRef.current) return;
      refreshedRef.current = true;
      router.refresh();
    };

    let waiting = false;
    let retries = 0;
    const handleEvent = (raw: MessageEvent) => {
      try {
        const parsed = JSON.parse(raw.data) as AgentSseEvent;
        if (eventSourceRef.current !== es) return;
        waiting = parsed.type === "waiting";
        setEvents((prev) => [...prev.filter(e => e.type !== "waiting"), parsed]);

        if (parsed.type === "hitl_interrupt") {
          hasCompletedLiveStreamRef.current = true;
          const gateNode = String(parsed.node ?? "").toLowerCase();
          if (gateNode.includes("gate_3")) {
            setPausedGateLabel("Langkah 3");
          } else if (gateNode.includes("gate_2")) {
            setPausedGateLabel("Langkah 2");
          } else if (gateNode.includes("gate_1")) {
            setPausedGateLabel("Langkah 1");
          }
          setConnectionState("paused");
          refreshStatus();
        } else if (parsed.type === "done") {
          hasCompletedLiveStreamRef.current = true;
          const nextStatus = parsed.payload?.status;
          setConnectionState(
            nextStatus === "COMPLETED" ? "completed" : "paused"
          );
          closeStream();
          refreshStatus();
        } else if (parsed.type === "error") {
          setErrorMsg(parsed.message);
          setConnectionState("error");
          closeStream();
          refreshStatus();
        }
      } catch {
        // Ignore malformed frame safely.
      }
    };

    for (const type of STREAM_EVENT_TYPES) {
      es.addEventListener(type, handleEvent);
    }

    es.onerror = () => {
      if (eventSourceRef.current === es) {
        // A waiting stream deliberately ends. Let EventSource reconnect with backoff.
        if (waiting && es.readyState === EventSource.CONNECTING && retries++ < 5) return;
        setErrorMsg("Koneksi terputus. Status terakhir mungkin berubah.");
        closeStream();
        refreshStatus();
        setConnectionState((prev) =>
          prev === "paused" || prev === "completed" || prev === "restored"
            ? prev
            : "error"
        );
      }
    };
  }, [closeStream, router, threadId]);

  useEffect(() => {
    if (onStatusChange) {
      onStatusChange(
        mapConsoleConnectionToAgentCoreState(connectionState, initialStatus)
      );
    }
  }, [connectionState, initialStatus, onStatusChange]);

  useEffect(() => {
    if (initialStatus === "PROCESSING") {
      startStream();
    } else if (!hasCompletedLiveStreamRef.current) {
      void loadHistoricalLogs();
    } else if (initialStatus === "COMPLETED") {
      setConnectionState("completed");
    }

    return () => {
      closeStream();
    };
  }, [closeStream, initialStatus, loadHistoricalLogs, startStream]);

  const statusMeta = (() => {
    switch (connectionState) {
      case "streaming":
        return {
          label: "SEDANG MENGHITUNG",
          dotClass: "bg-lime motion-safe:animate-pulse",
          pillClass: "bg-lime/15 text-lime border-lime/30",
        };
      case "paused":
        return {
          label: `MENUNGGU · ${pausedGateLabel}`,
          dotClass: "bg-lime",
          pillClass: "bg-lime/15 text-lime border-lime/30",
        };
      case "completed":
        return {
          label: "SELESAI",
          dotClass: "bg-ink",
          pillClass: "bg-lime text-ink border-lime-hover",
        };
      case "error":
        return {
          label: "TERPUTUS",
          dotClass: "bg-danger-dark",
          pillClass: "bg-danger-dark/15 text-danger-dark border-danger-dark/40",
        };
      default:
        return {
          label: "TERSIMPAN",
          dotClass: "bg-lime",
          pillClass: "bg-white/10 text-zinc-200 border-white/15",
        };
    }
  })();

  const toggleExpand = (idx: number) => {
    setExpanded((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  return (
    <section
      aria-label="Tahapan proses sistem"
      className="overflow-hidden rounded-3xl border border-white/10 bg-charcoal-deep text-zinc-100"
    >
      <div
        className={`flex flex-col justify-between gap-3 border-b border-white/10 bg-charcoal sm:flex-row sm:items-center ${
          compact ? "px-4 py-3.5" : "px-5 py-4 sm:px-6"
        }`}
      >
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold tracking-tight text-white">
              Tahapan Proses Otomatis
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide ${statusMeta.pillClass}`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
                aria-hidden="true"
              />
              {statusMeta.label}
            </span>
          </div>
          <p className="truncate font-mono text-[11px] text-zinc-400">
            Kode sesi: {threadId}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadHistoricalLogs()}
            disabled={connectionState === "streaming"}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 text-xs font-semibold text-zinc-200 transition-colors hover:bg-white/10 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Muat Ulang
          </button>
          <button
            type="button"
            onClick={startStream}
            disabled={initialStatus !== "PROCESSING" || connectionState === "streaming"}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-lime px-4 text-xs font-bold text-ink transition-colors hover:bg-lime-hover disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime"
          >
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
            {connectionState === "streaming" ? "Menghitung..." : "Sambungkan kembali"}
          </button>
        </div>
      </div>

      <div
        className={`space-y-3 overflow-y-auto ${
          compact ? "max-h-[420px] p-4" : "max-h-[520px] p-5 sm:p-6"
        }`}
      >
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-danger-dark/40 bg-danger-dark/10 px-4 py-3 text-xs text-danger-dark"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-semibold">{errorMsg}</p>
              <p className="opacity-90">
                {initialStatus === "PROCESSING"
                  ? "Pilih Sambungkan kembali untuk memeriksa proses."
                  : "Pilih Muat Ulang untuk membaca catatan proses."}
              </p>
            </div>
          </div>
        )}

        {events.length === 0 ? (
          connectionState === "streaming" ? (
            <div className="space-y-3" aria-live="polite">
              <p className="text-xs text-zinc-300">
                Sedang membaca laporan dan menghitung semua selisih...
              </p>
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-16 rounded-2xl bg-charcoal motion-safe:animate-pulse"
                />
              ))}
            </div>
          ) : (
            <div className="space-y-3 rounded-2xl border border-white/10 bg-charcoal px-5 py-7 text-center">
              <p className="text-sm text-zinc-300">
                Belum ada catatan proses untuk sesi ini.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={startStream}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-lime px-4 text-xs font-bold text-ink transition-colors hover:bg-lime-hover"
                >
                  <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                  Mulai Proses
                </button>
                <button
                  type="button"
                  onClick={() => void loadHistoricalLogs()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-4 text-xs font-semibold text-zinc-200 transition-colors hover:bg-white/10"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Muat Catatan
                </button>
              </div>
            </div>
          )
        ) : (
          <ol className="divide-y divide-white/10">
            {events.map((ev, idx) => {
              const Icon = getEventIcon(ev.type);
              const isOpen = Boolean(expanded[idx]);
              const hasPayload =
                ev.payload !== undefined && Object.keys(ev.payload).length > 0;

              return (
                <m.li
                  key={`${ev.timestamp}-${idx}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                  className="py-3.5"
                >
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <Icon
                        aria-hidden="true"
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          ev.type === "error"
                            ? "text-danger-dark"
                            : ev.type === "hitl_interrupt" ||
                                ev.type === "verifier_check"
                              ? "text-lime"
                              : "text-zinc-300"
                        }`}
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-white sm:text-sm">
                            {ev.title ?? ev.node ?? ev.type}
                          </span>
                          {ev.badges?.map((badge) => (
                            <span
                              key={badge.label}
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${BADGE_CLASSES[badge.tone]}`}
                            >
                              {badge.label}
                            </span>
                          ))}
                        </div>
                        <p className="text-xs leading-relaxed text-zinc-300">
                          {ev.message}
                        </p>
                      </div>
                    </div>

                    <span className="shrink-0 pl-6 font-mono text-[10px] text-zinc-400 tabular-nums sm:pl-0">
                      {formatTime(ev.timestamp)}
                    </span>
                  </div>

                  {hasPayload && (
                    <div className="mt-1.5 pl-6">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => toggleExpand(idx)}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-lg px-1.5 font-mono text-[11px] font-semibold text-lime transition-colors hover:text-lime-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime"
                      >
                        {isOpen ? (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {isOpen ? "Sembunyikan data teknis" : "Lihat data teknis"}
                      </button>

                      <AnimatePresence initial={false}>
                        {isOpen && (
                          <m.pre
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -4 }}
                            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                            className="mt-1.5 overflow-x-auto rounded-xl border border-white/10 bg-black/45 p-3 font-mono text-[11px] leading-relaxed text-zinc-200"
                          >
                            {JSON.stringify(ev.payload, null, 2)}
                          </m.pre>
                        )}
                      </AnimatePresence>
                    </div>
                  )}
                </m.li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
