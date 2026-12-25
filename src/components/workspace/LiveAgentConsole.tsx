"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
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
  Terminal,
  Wrench,
} from "lucide-react";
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
  "done",
];

const BADGE_CLASSES: Record<
  NonNullable<AgentSseEvent["badges"]>[number]["tone"],
  string
> = {
  lime: "bg-lime text-ink border-lime-hover",
  emerald: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  amber: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  sky: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  red: "bg-red-500/15 text-red-300 border-red-500/30",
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
  let title = entry.action_type;
  let message = `Tercatat pada Audit Chain #${entry.batch_seq} oleh ${entry.actor}.`;

  if (entry.action_type === "SCHEMA_NORMALIZED") {
    type = "tool_call";
    const isHit = Boolean(payload.schema_cache_hit);
    title = isHit
      ? "lookupOrInferSchema (Cache Hit)"
      : "lookupOrInferSchema (Schema Drift)";
    message = isHit
      ? `Schema Mapping diambil dari cache Neon (0 token LLM, sumber: ${String(payload.schema_source ?? "cache")}).`
      : `Header baru terdeteksi (Schema Drift) — dipetakan via ${String(payload.schema_source ?? "deterministic_fallback")} & disimpan ke Neon.`;
    badges.push(
      isHit
        ? { label: "Cache Hit", tone: "emerald" }
        : { label: "Schema Drift", tone: "amber" }
    );
  } else if (entry.action_type === "SHIPPING_FORENSICS_CHECK") {
    type = "tool_call";
    title = "Shipping Forensics (Vision & Biteship)";
    const shippingSources =
      payload.shipping_sources && typeof payload.shipping_sources === "object"
        ? Object.values(payload.shipping_sources as Record<string, unknown>)
        : [];
    if (shippingSources.includes("biteship_live")) {
      badges.push({ label: "Biteship Live", tone: "sky" });
    }
    if (shippingSources.includes("local_fallback")) {
      badges.push({ label: "Local Fallback", tone: "amber" });
    }
    message = `Memeriksa ${String(payload.checked_count ?? shippingSources.length)} lampiran Shipping Evidence terhadap tarif kurir.`;
  } else if (entry.action_type === "DETERMINISTIC_AUDIT_COMPLETED") {
    type = "tool_call";
    title = "Deterministic Audit Engine";
    message = `Audit selesai: ${String(payload.total_orders ?? 0)} pesanan, ${String(payload.finding_count ?? 0)} Audit Finding, status pajak ${String(payload.tax_status ?? "SAFE")}.`;
    const shippingSources =
      payload.shipping_sources && typeof payload.shipping_sources === "object"
        ? Object.values(payload.shipping_sources as Record<string, unknown>)
        : [];
    if (shippingSources.includes("biteship_live")) {
      badges.push({ label: "Biteship Live", tone: "sky" });
    }
    if (shippingSources.includes("local_fallback")) {
      badges.push({ label: "Local Fallback", tone: "amber" });
    }
  } else if (entry.action_type === "NEURO_SYMBOLIC_VERIFIER_RETRY") {
    type = "verifier_check";
    title = `Verifier Retry #${String(payload.retry_count ?? 1)}`;
    message = `Ditemukan ${String(payload.error_count ?? 0)} ketidaksesuaian pada draf LLM; melakukan retry drafting.`;
    badges.push({ label: "Retry", tone: "amber" });
  } else if (entry.action_type === "NEURO_SYMBOLIC_VERIFIED") {
    type = "verifier_check";
    const fallbackUsed = Boolean(payload.verifier_fallback);
    title = "Neuro-Symbolic Verifier: Lolos (Rp0 Diff)";
    message = fallbackUsed
      ? "Seluruh 3 draf HITL Gate menggunakan template deterministik terverifikasi (Rp0 selisih)."
      : "Kedua lapis verifikasi (structured_numbers + literal Rp prosa) lolos dengan selisih Rp0.";
    badges.push({ label: "Rp0 Diff", tone: "emerald" });
    badges.push(
      fallbackUsed
        ? { label: "Deterministic Fallback", tone: "amber" }
        : { label: "LLM Verified", tone: "lime" }
    );
  } else if (entry.actor === "HUMAN_USER") {
    badges.push({ label: "HITL Decision", tone: "lime" });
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
  const [pausedGateLabel, setPausedGateLabel] = useState<string>("HITL");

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
        throw new Error(data?.error || "Gagal memuat log historis agen.");
      }
      const logs: AuditLogEntry[] = Array.isArray(data.entries)
        ? data.entries
        : [];
      const mapped = logs.map(mapAuditLogToEvent);
      if (initialStatus === "WAITING_HITL") {
        mapped.push({
          type: "hitl_interrupt",
          node: "hitl_gate_1_dispute",
          title: "Pause: Menunggu Keputusan HITL Gate",
          message:
            "State LangGraph tersimpan di checkpointer Neon. Siap untuk review manusia tanpa re-streaming.",
          timestamp:
            logs.length > 0
              ? logs[logs.length - 1].created_at
              : new Date().toISOString(),
          badges: [{ label: "WAITING_HITL", tone: "lime" }],
        });
      }
      setEvents(mapped);
      setConnectionState(
        initialStatus === "COMPLETED" ? "completed" : "restored"
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal memuat log historis agen."
      );
      setConnectionState("error");
    }
  }, [batchId, initialStatus]);

  const startStream = useCallback(() => {
    closeStream();
    refreshedRef.current = false;
    hasCompletedLiveStreamRef.current = false;
    setPausedGateLabel("HITL");
    setErrorMsg(null);
    setEvents([]);
    setConnectionState("streaming");

    const es = new EventSource(
      `/api/v1/audits/${encodeURIComponent(threadId)}/stream`
    );
    eventSourceRef.current = es;

    const handleEvent = (raw: MessageEvent) => {
      try {
        const parsed = JSON.parse(raw.data) as AgentSseEvent;
        setEvents((prev) => [...prev, parsed]);

        if (parsed.type === "hitl_interrupt") {
          hasCompletedLiveStreamRef.current = true;
          const gateNode = String(parsed.node ?? "").toLowerCase();
          if (gateNode.includes("gate_3")) {
            setPausedGateLabel("GATE 3");
          } else if (gateNode.includes("gate_2")) {
            setPausedGateLabel("GATE 2");
          } else if (gateNode.includes("gate_1")) {
            setPausedGateLabel("GATE 1");
          }
          setConnectionState("paused");
          if (!refreshedRef.current) {
            refreshedRef.current = true;
            router.refresh();
          }
        } else if (parsed.type === "done") {
          hasCompletedLiveStreamRef.current = true;
          const nextStatus = parsed.payload?.status;
          setConnectionState(
            nextStatus === "COMPLETED" ? "completed" : "paused"
          );
          closeStream();
          if (!refreshedRef.current) {
            refreshedRef.current = true;
            router.refresh();
          }
        } else if (parsed.type === "error") {
          setErrorMsg(parsed.message);
          setConnectionState("error");
          closeStream();
        }
      } catch {
        // Ignore malformed frame safely
      }
    };

    for (const type of STREAM_EVENT_TYPES) {
      es.addEventListener(type, handleEvent);
    }

    es.onerror = () => {
      // Only flag error if stream didn't finish normally
      if (eventSourceRef.current === es) {
        closeStream();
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
          label: "LIVE SSE",
          dotClass: "bg-lime animate-pulse",
          pillClass: "bg-lime/15 text-lime border-lime/30",
        };
      case "paused":
        return {
          label: `PAUSED · ${pausedGateLabel}`,
          dotClass: "bg-lime",
          pillClass: "bg-lime/15 text-lime border-lime/30",
        };
      case "completed":
        return {
          label: "COMPLETED",
          dotClass: "bg-emerald-400",
          pillClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
        };
      case "error":
        return {
          label: "DISCONNECTED",
          dotClass: "bg-red-400",
          pillClass: "bg-red-500/15 text-red-300 border-red-500/30",
        };
      default:
        return {
          label: "RESTORED FROM NEON",
          dotClass: "bg-emerald-400",
          pillClass: "bg-white/10 text-zinc-200 border-white/15",
        };
    }
  })();

  const toggleExpand = (idx: number) => {
    setExpanded((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  return (
    <section
      aria-label="Live Agent Reasoning Console"
      className="rounded-3xl bg-charcoal-deep text-zinc-100 border border-white/10 overflow-hidden shadow-lg"
    >
      <div
        className={`bg-charcoal border-b border-white/10 ${
          compact ? "px-4 py-3.5" : "px-5 sm:px-6 py-4"
        } flex flex-col ${
          compact ? "gap-2.5" : "sm:flex-row sm:items-center justify-between gap-3"
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-lime/15 border border-lime/25 flex items-center justify-center shrink-0">
            <Terminal className="w-4 h-4 text-lime" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-white tracking-tight">
                Live Agent Console
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide ${statusMeta.pillClass}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                {statusMeta.label}
              </span>
            </div>
            <p className="font-mono text-[10px] text-zinc-400 truncate">
              LangGraph.js 7-Node · {threadId}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadHistoricalLogs()}
            disabled={connectionState === "streaming"}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/15 px-3 py-1.5 text-[11px] font-semibold text-zinc-200 transition disabled:opacity-40 cursor-pointer min-h-[34px]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Muat Log
          </button>
          <button
            type="button"
            onClick={startStream}
            disabled={connectionState === "streaming"}
            className="inline-flex items-center gap-1.5 rounded-full bg-lime hover:bg-lime-hover text-ink px-3.5 py-1.5 text-[11px] font-bold transition disabled:opacity-50 cursor-pointer min-h-[34px]"
          >
            <Activity className="w-3.5 h-3.5" />
            {connectionState === "streaming" ? "Streaming…" : "Putar Ulang"}
          </button>
        </div>
      </div>

      <div
        className={`${
          compact ? "p-4 max-h-[430px]" : "p-5 sm:p-6 max-h-[520px]"
        } space-y-2.5 overflow-y-auto`}
      >
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {events.length === 0 ? (
          <div className="rounded-2xl bg-charcoal border border-white/5 px-5 py-8 text-center text-xs sm:text-sm text-zinc-400 font-mono">
            {connectionState === "streaming"
              ? "Menghubungkan ke SSE stream LangGraph…"
              : "Belum ada jejak penalaran agen untuk batch ini."}
          </div>
        ) : (
          <ol className="space-y-2.5">
            {events.map((ev, idx) => {
              const Icon = getEventIcon(ev.type);
              const isOpen = Boolean(expanded[idx]);
              const hasPayload =
                ev.payload !== undefined && Object.keys(ev.payload).length > 0;

              return (
                <li
                  key={`${ev.timestamp}-${idx}`}
                  className={`rounded-2xl border px-4 py-3 transition ${
                    ev.type === "hitl_interrupt"
                      ? "bg-lime/5 border-lime/30"
                      : ev.type === "error"
                        ? "bg-red-500/5 border-red-500/30"
                        : "bg-charcoal border-white/10"
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          ev.type === "hitl_interrupt"
                            ? "text-lime"
                            : ev.type === "verifier_check"
                              ? "text-emerald-400"
                              : ev.type === "error"
                                ? "text-red-400"
                                : ev.type === "tool_call"
                                  ? "text-sky-300"
                                  : "text-zinc-300"
                        }`}
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs sm:text-sm font-bold text-white">
                            {ev.title ?? ev.node ?? ev.type}
                          </span>
                          {ev.badges?.map((badge) => (
                            <span
                              key={badge.label}
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${BADGE_CLASSES[badge.tone]}`}
                            >
                              {badge.label}
                            </span>
                          ))}
                        </div>
                        <p className="text-xs text-zinc-300 leading-relaxed">
                          {ev.message}
                        </p>
                      </div>
                    </div>

                    <span className="font-mono text-[10px] text-zinc-500 tabular-nums shrink-0 pl-6 sm:pl-0">
                      {formatTime(ev.timestamp)}
                    </span>
                  </div>

                  {hasPayload && (
                    <div className="mt-2.5 pl-6">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => toggleExpand(idx)}
                        className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-lime/90 hover:text-lime cursor-pointer"
                      >
                        {isOpen ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                        {isOpen ? "Sembunyikan JSON" : "Lihat Tool Payload JSON"}
                      </button>

                      {isOpen && (
                        <pre className="mt-2 overflow-x-auto rounded-xl bg-black/45 border border-white/10 p-3 font-mono text-[11px] leading-relaxed text-zinc-200">
                          {JSON.stringify(ev.payload, null, 2)}
                        </pre>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
