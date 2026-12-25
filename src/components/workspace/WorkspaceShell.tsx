"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Camera,
  CheckCircle2,
  Cpu,
  Database,
  FileSpreadsheet,
  LayoutDashboard,
  Lock,
  Plus,
  ShieldCheck,
  Store,
  TrendingUp,
} from "lucide-react";
import { AgentCoreWrapper } from "@/components/workspace/AgentCoreWrapper";
import {
  mapBatchStatusToAgentCoreState,
  type AgentCoreState,
} from "@/components/workspace/agent-core-types";
import { AuditTrailTab } from "@/components/workspace/AuditTrailTab";
import { FindingsAndRadarView } from "@/components/workspace/FindingsAndRadarView";
import { HitlReviewDrawer } from "@/components/workspace/HitlReviewDrawer";
import { LiveAgentConsole } from "@/components/workspace/LiveAgentConsole";
import { ShippingEvidenceModal } from "@/components/workspace/ShippingEvidenceModal";
import { SkuMarginTab } from "@/components/workspace/SkuMarginTab";
import {
  formatBpsPercent,
  formatRupiah,
  type AuditFinding,
  type BatchStatus,
  type DeterministicSummary,
  type HitlApproval,
  type PresetType,
  type SettlementTransaction,
  type SkuPriceUpdate,
  type StoreContext,
} from "@/lib/domain/types";

export interface WorkspaceBatchMeta {
  id: string;
  thread_id: string;
  preset_type: PresetType;
  store_name: string;
  marketplace: string;
  file_name: string;
  total_orders: number;
  gross_revenue_idr: number;
  detected_leakage_idr: number;
  status: BatchStatus;
  created_at: string;
}

export interface WorkspaceRawIngestMeta {
  headers?: string[];
  raw_rows_count: number;
  evidence_images_count: number;
  canonical_ready: boolean;
}

export interface WorkspaceShellProps {
  batch: WorkspaceBatchMeta;
  storeContext: StoreContext;
  transactions: SettlementTransaction[];
  findings: AuditFinding[];
  deterministicSummary: DeterministicSummary | null;
  hitlApprovals: HitlApproval[];
  skuPriceUpdates: SkuPriceUpdate[];
  rawIngest: WorkspaceRawIngestMeta | null;
}

type WorkspaceTab = "findings" | "margin" | "audit";
type MobilePane = "console" | "financial";

const PMK37_THRESHOLD_IDR = 500_000_000;
const RADAR_MAX_SCALE_IDR = 600_000_000;

function formatPresetBadge(preset: PresetType): string {
  switch (preset) {
    case "standard":
      return "Standard Demo";
    case "schema_drift":
      return "Schema Drift";
    default:
      return "Custom";
  }
}

function getBatchStatusBadge(status: BatchStatus) {
  switch (status) {
    case "PROCESSING":
      return {
        label: "PROCESSING",
        className: "bg-lime/20 text-lime border-lime/40",
        dotClass: "bg-lime animate-pulse",
      };
    case "WAITING_HITL":
      return {
        label: "WAITING HITL",
        className: "bg-amber-500/20 text-amber-300 border-amber-400/40",
        dotClass: "bg-amber-400 animate-pulse",
      };
    case "COMPLETED":
      return {
        label: "COMPLETED",
        className: "bg-emerald-500/20 text-emerald-300 border-emerald-400/40",
        dotClass: "bg-emerald-400",
      };
    default:
      return {
        label: status,
        className: "bg-rose-500/20 text-rose-300 border-rose-400/40",
        dotClass: "bg-rose-400",
      };
  }
}

export function WorkspaceShell({
  batch,
  storeContext,
  transactions,
  findings,
  deterministicSummary,
  hitlApprovals,
  skuPriceUpdates,
  rawIngest,
}: WorkspaceShellProps) {
  const [coreState, setCoreState] = useState<AgentCoreState>(() =>
    mapBatchStatusToAgentCoreState(batch.status)
  );
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("findings");
  const [mobilePane, setMobilePane] = useState<MobilePane>(
    batch.status === "PROCESSING" ? "console" : "financial"
  );
  const [inspectedFinding, setInspectedFinding] = useState<AuditFinding | null>(
    null
  );

  const activeGateLabel = useMemo(() => {
    const active = hitlApprovals.find((a) => a.decision === "ACTIVE_PENDING");
    if (!active) return null;
    if (active.gate_type === "GATE_1_DISPUTE") return "GATE 1";
    if (active.gate_type === "GATE_2_TAX_PMK37") return "GATE 2";
    return "GATE 3";
  }, [hitlApprovals]);

  const shippingFindings = useMemo(
    () => findings.filter((f) => f.finding_type === "SHIPPING_DISCREPANCY"),
    [findings]
  );

  const inspectedTx = useMemo(() => {
    if (!inspectedFinding) return null;
    if (inspectedFinding.transaction_id) {
      const byId = transactions.find(
        (t) => t.id === inspectedFinding.transaction_id
      );
      if (byId) return byId;
    }
    const orderId = inspectedFinding.details?.order_id
      ? String(inspectedFinding.details.order_id)
      : null;
    if (orderId) {
      return transactions.find((t) => t.order_id === orderId) ?? null;
    }
    return null;
  }, [inspectedFinding, transactions]);

  const effectiveSummary: DeterministicSummary = useMemo(() => {
    if (deterministicSummary) return deterministicSummary;
    const ytdTotal = storeContext.ytd_prior_revenue_idr + batch.gross_revenue_idr;
    const excess = Math.max(0, ytdTotal - PMK37_THRESHOLD_IDR);
    return {
      total_orders: batch.total_orders,
      gross_revenue_idr: batch.gross_revenue_idr,
      total_leakage_idr: batch.detected_leakage_idr,
      admin_discount_leakage_idr: 0,
      cod_return_leakage_idr: 0,
      shipping_discrepancy_idr: 0,
      ytd_prior_revenue_idr: storeContext.ytd_prior_revenue_idr,
      ytd_total_revenue_idr: ytdTotal,
      tax_status:
        ytdTotal > PMK37_THRESHOLD_IDR
          ? "EXCEEDED_THRESHOLD"
          : ytdTotal >= 400_000_000
            ? "APPROACHING_THRESHOLD"
            : "SAFE",
      estimated_pph22_idr: Math.floor((excess * 50) / 10000),
      eroded_sku_count: 0,
    };
  }, [batch, deterministicSummary, storeContext.ytd_prior_revenue_idr]);

  const thresholdBps = Math.floor(
    (effectiveSummary.ytd_total_revenue_idr * 10000) / PMK37_THRESHOLD_IDR
  );
  const markerLeftPct = Math.min(
    100,
    Math.max(
      0,
      Math.floor(
        (effectiveSummary.ytd_total_revenue_idr * 100) / RADAR_MAX_SCALE_IDR
      )
    )
  );

  const taxBadge =
    effectiveSummary.tax_status === "EXCEEDED_THRESHOLD"
      ? {
          text: "Melebihi Batas Rp500 Juta",
          className: "bg-rose-100 text-rose-900 border-rose-200",
        }
      : effectiveSummary.tax_status === "APPROACHING_THRESHOLD"
        ? {
            text: "Mendekati Batas Rp500 Juta",
            className: "bg-amber-100 text-amber-900 border-amber-200",
          }
        : {
            text: "Aman di Bawah Rp400 Juta",
            className: "bg-emerald-100 text-emerald-900 border-emerald-200",
          };

  const statusBadge = getBatchStatusBadge(batch.status);

  return (
    <div className="min-h-screen bg-cream text-ink overflow-x-hidden">
      {/* Compact Top Workspace Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-charcoal-deep text-white">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              className="inline-flex items-center gap-2 shrink-0 group focus:outline-none focus-visible:ring-2 focus-visible:ring-lime rounded-lg"
            >
              <span className="w-8 h-8 rounded-xl bg-lime text-ink flex items-center justify-center font-extrabold">
                <ShieldCheck className="w-4 h-4" />
              </span>
              <span className="hidden sm:inline font-extrabold tracking-tight text-sm text-white group-hover:text-lime transition">
                SettleGuard AI
              </span>
            </Link>

            <span className="hidden md:inline-block h-5 w-px bg-white/15 shrink-0" />

            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="text-xs sm:text-sm font-bold text-white truncate">
                  {storeContext.store_name}
                </h1>
                <span className="hidden sm:inline-flex items-center rounded-full bg-white/10 border border-white/15 px-2 py-0.5 text-[10px] font-mono font-semibold text-zinc-200 shrink-0">
                  {formatPresetBadge(batch.preset_type)}
                </span>
              </div>
              <p className="hidden sm:flex items-center gap-1.5 text-[11px] font-mono text-zinc-400 truncate">
                <FileSpreadsheet className="w-3 h-3 shrink-0" />
                <span className="truncate">{batch.file_name}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`hidden md:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wide ${statusBadge.className}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${statusBadge.dotClass}`} />
              {statusBadge.label}
            </span>

            <Link
              href="/workspace"
              className="inline-flex items-center gap-1.5 rounded-full bg-lime hover:bg-lime-hover text-ink px-3.5 py-2 text-xs font-bold transition min-h-[40px] shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Audit Baru</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Mobile Pane Switcher */}
      <div className="lg:hidden sticky top-16 z-20 bg-cream/95 backdrop-blur border-b border-border-soft px-4 py-2.5">
        <div className="grid grid-cols-2 gap-2 rounded-full bg-cream-soft p-1 border border-border-soft">
          <button
            type="button"
            onClick={() => setMobilePane("financial")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold transition min-h-[44px] cursor-pointer ${
              mobilePane === "financial"
                ? "bg-charcoal text-lime shadow-sm"
                : "text-charcoal hover:bg-white/60"
            }`}
          >
            <LayoutDashboard className="w-4 h-4 shrink-0" />
            <span>Workspace</span>
          </button>
          <button
            type="button"
            onClick={() => setMobilePane("console")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold transition min-h-[44px] cursor-pointer ${
              mobilePane === "console"
                ? "bg-charcoal text-lime shadow-sm"
                : "text-charcoal hover:bg-white/60"
            }`}
          >
            <Cpu className="w-4 h-4 shrink-0" />
            <span>Agen 3D &amp; Log</span>
          </button>
        </div>
      </div>

      {/* Balanced Dual-Pane Shell: 35% Dark Left / 65% Warm Cream Right on Desktop */}
      <div className="max-w-[1600px] mx-auto lg:grid lg:grid-cols-[minmax(340px,35%)_1fr] min-h-[calc(100vh-4rem)]">
        {/* LEFT PANE: Deep Charcoal (#1A1A1A) */}
        <aside
          className={`${
            mobilePane === "console" ? "flex" : "hidden lg:flex"
          } flex-col gap-4 bg-charcoal-deep border-r border-white/10 p-4 sm:p-5 lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:overflow-y-auto min-w-0`}
        >
          <AgentCoreWrapper
            state={coreState}
            activeGateLabel={activeGateLabel}
          />

          <LiveAgentConsole
            threadId={batch.thread_id}
            batchId={batch.id}
            initialStatus={batch.status}
            onStatusChange={setCoreState}
            compact
          />
        </aside>

        {/* RIGHT PANE: Warm Cream (#F7F5EE) */}
        <main
          className={`${
            mobilePane === "financial" ? "block" : "hidden lg:block"
          } bg-cream p-4 sm:p-6 lg:p-7 space-y-6 min-w-0`}
        >
          {/* 4 Crisp KPI Summary Cards */}
          <section
            aria-label="Ringkasan KPI Batch"
            className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4"
          >
            <div className="rounded-3xl bg-white border border-border-soft p-4 sm:p-5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Total Orders
              </div>
              <div className="mt-1.5 font-mono text-2xl font-extrabold tabular-nums text-ink">
                {effectiveSummary.total_orders}
              </div>
              <div className="mt-1 text-[11px] text-muted uppercase font-mono">
                {batch.marketplace}
              </div>
            </div>

            <div className="rounded-3xl bg-white border border-border-soft p-4 sm:p-5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Gross Revenue
              </div>
              <div className="mt-1.5 font-mono text-lg sm:text-xl font-extrabold tabular-nums text-ink break-words">
                {formatRupiah(effectiveSummary.gross_revenue_idr)}
              </div>
              <div className="mt-1 text-[11px] text-muted">
                Omzet bruto batch ini
              </div>
            </div>

            <div className="rounded-3xl bg-charcoal text-white border border-charcoal p-4 sm:p-5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Detected Leakage
              </div>
              <div className="mt-1.5 font-mono text-lg sm:text-xl font-extrabold tabular-nums text-lime break-words">
                {formatRupiah(effectiveSummary.total_leakage_idr)}
              </div>
              <div className="mt-1 text-[11px] text-zinc-300">
                Potensi klaim Rp0 diff
              </div>
            </div>

            <div className="rounded-3xl bg-white border border-border-soft p-4 sm:p-5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Eroded SKUs
              </div>
              <div className="mt-1.5 font-mono text-2xl font-extrabold tabular-nums text-rose-700">
                {effectiveSummary.eroded_sku_count}
              </div>
              <div className="mt-1 text-[11px] text-muted">
                Target margin {formatBpsPercent(storeContext.target_margin_bps)}
              </div>
            </div>
          </section>

          {/* Three-Zone PMK 37/2025 Tax Threshold Radar */}
          <section className="bg-white rounded-3xl p-5 sm:p-6 border border-border-soft space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-ink">
                  Tax Threshold Radar (PMK 37/2025)
                </h2>
                <p className="text-xs text-muted">
                  Akumulasi omzet YTD terhadap batas bebas PPh 22 Rp500.000.000
                  (tarif 0,5% / 50 bps atas kelebihannya).
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${taxBadge.className}`}
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                {taxBadge.text}
              </span>
            </div>

            <div className="space-y-2 pt-1">
              <div className="relative h-5 w-full rounded-full overflow-hidden flex border border-border-soft">
                <div
                  className="h-full bg-emerald-200/85"
                  style={{ width: "66%" }}
                  title="Aman (< Rp400.000.000)"
                />
                <div
                  className="h-full bg-amber-200/90 border-l border-white"
                  style={{ width: "17%" }}
                  title="Waspada (Rp400.000.000 – Rp500.000.000)"
                />
                <div
                  className="h-full bg-rose-200/90 border-l border-white"
                  style={{ width: "17%" }}
                  title="Melebihi (> Rp500.000.000)"
                />
                <div
                  className="absolute top-0 bottom-0 w-1.5 bg-charcoal shadow rounded-full"
                  style={{ left: `calc(${markerLeftPct}% - 3px)` }}
                  aria-label={`Posisi YTD ${formatRupiah(effectiveSummary.ytd_total_revenue_idr)}`}
                />
              </div>

              <div className="flex justify-between text-[11px] font-mono tabular-nums text-muted">
                <span>Rp0</span>
                <span className="hidden sm:inline">Rp400 Jt (Waspada)</span>
                <span className="font-bold text-ink">Rp500 Jt (PMK 37)</span>
                <span>Rp600 Jt</span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
              <div className="rounded-2xl bg-cream/70 border border-border-soft p-3">
                <div className="text-[11px] text-muted">YTD Sebelumnya</div>
                <div className="font-mono text-xs sm:text-sm font-semibold tabular-nums text-ink mt-0.5">
                  {formatRupiah(effectiveSummary.ytd_prior_revenue_idr)}
                </div>
              </div>
              <div className="rounded-2xl bg-cream/70 border border-border-soft p-3">
                <div className="text-[11px] text-muted">Omzet Batch</div>
                <div className="font-mono text-xs sm:text-sm font-semibold tabular-nums text-ink mt-0.5">
                  {formatRupiah(effectiveSummary.gross_revenue_idr)}
                </div>
              </div>
              <div className="rounded-2xl bg-cream/70 border border-border-soft p-3">
                <div className="text-[11px] text-muted">Total YTD (%)</div>
                <div className="font-mono text-xs sm:text-sm font-bold tabular-nums text-ink mt-0.5">
                  {formatRupiah(effectiveSummary.ytd_total_revenue_idr)}
                  <span className="block text-[10px] font-normal text-muted">
                    {formatBpsPercent(thresholdBps)} dari batas
                  </span>
                </div>
              </div>
              <div className="rounded-2xl bg-cream/70 border border-border-soft p-3">
                <div className="text-[11px] text-muted">Est. PPh 22</div>
                <div className="font-mono text-xs sm:text-sm font-bold tabular-nums text-ink mt-0.5">
                  {formatRupiah(effectiveSummary.estimated_pph22_idr)}
                </div>
              </div>
            </div>
          </section>

          {/* 3-Step HITL Action Strip & Slide-Over Drawer */}
          <HitlReviewDrawer
            approvals={hitlApprovals}
            storeContext={storeContext}
            batchStatus={batch.status}
            findings={findings}
            skuPriceUpdates={skuPriceUpdates}
          />

          {/* 3 Clean Workspace Tabs */}
          <section className="space-y-4">
            <div
              role="tablist"
              aria-label="Tab Analisis Workspace"
              className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "findings"}
                onClick={() => setActiveTab("findings")}
                className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-2.5 text-xs sm:text-sm font-bold transition min-h-[44px] cursor-pointer shrink-0 ${
                  activeTab === "findings"
                    ? "bg-charcoal text-lime shadow-sm"
                    : "bg-white border border-border-soft text-charcoal hover:bg-cream-soft"
                }`}
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Temuan Audit &amp; Bukti Foto</span>
                <span className="font-mono text-[11px] opacity-80">
                  {findings.length}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "margin"}
                onClick={() => setActiveTab("margin")}
                className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-2.5 text-xs sm:text-sm font-bold transition min-h-[44px] cursor-pointer shrink-0 ${
                  activeTab === "margin"
                    ? "bg-charcoal text-lime shadow-sm"
                    : "bg-white border border-border-soft text-charcoal hover:bg-cream-soft"
                }`}
              >
                <TrendingUp className="w-4 h-4 shrink-0" />
                <span>Simulasi Margin SKU</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "audit"}
                onClick={() => setActiveTab("audit")}
                className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-2.5 text-xs sm:text-sm font-bold transition min-h-[44px] cursor-pointer shrink-0 ${
                  activeTab === "audit"
                    ? "bg-charcoal text-lime shadow-sm"
                    : "bg-white border border-border-soft text-charcoal hover:bg-cream-soft"
                }`}
              >
                <Lock className="w-4 h-4 shrink-0" />
                <span>Audit Trail (SHA-256)</span>
              </button>
            </div>

            {activeTab === "findings" && (
              <div className="space-y-5">
                {/* Quick Shipping Evidence Chips */}
                {shippingFindings.length > 0 && (
                  <div className="bg-white rounded-3xl p-4 sm:p-5 border border-border-soft space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-bold text-ink">
                        <Camera className="w-4 h-4 text-charcoal" />
                        <span>Bukti Foto Timbang &amp; Resi</span>
                      </div>
                      <span className="text-[11px] text-muted">
                        Klik untuk membuka inspeksi detail
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {shippingFindings.map((sf) => {
                        const orderId = String(sf.details?.order_id ?? "Order");
                        const resi = String(sf.details?.tracking_number ?? "-");
                        const isLive = sf.details?.source === "biteship_live";
                        return (
                          <button
                            key={sf.id}
                            type="button"
                            onClick={() => setInspectedFinding(sf)}
                            className="inline-flex items-center gap-2 rounded-2xl border border-border-soft bg-cream/70 hover:bg-lime/40 hover:border-lime-hover px-3.5 py-2 text-left transition min-h-[44px] cursor-pointer"
                          >
                            <Camera className="w-4 h-4 text-charcoal shrink-0" />
                            <div className="min-w-0">
                              <div className="font-mono text-xs font-bold text-ink">
                                {orderId} · {formatRupiah(sf.discrepancy_idr)}
                              </div>
                              <div className="font-mono text-[10px] text-muted">
                                {resi} ·{" "}
                                {isLive ? "Biteship Live" : "Local Fallback"}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <FindingsAndRadarView
                  summary={effectiveSummary}
                  findings={findings}
                  onInspectEvidence={setInspectedFinding}
                  hideSummaryAndRadar
                />

                {/* Store Context & Persistence Metadata */}
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  <div className="bg-white rounded-3xl p-5 border border-border-soft space-y-3">
                    <div className="flex items-center gap-2 text-sm font-bold text-charcoal">
                      <Store className="w-4 h-4" />
                      Store Context (Tersimpan di Neon)
                    </div>
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <dt className="text-muted">Pemilik (Sintetis)</dt>
                        <dd className="font-medium text-ink">
                          {storeContext.owner_name}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted">NPWP Fiktif</dt>
                        <dd className="font-mono text-ink">
                          {storeContext.fictional_npwp}
                        </dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="text-muted">Alamat</dt>
                        <dd className="text-ink">{storeContext.address}</dd>
                      </div>
                      <div>
                        <dt className="text-muted">Target Margin / Default HPP</dt>
                        <dd className="font-mono tabular-nums text-ink">
                          {formatBpsPercent(storeContext.target_margin_bps)} /{" "}
                          {formatBpsPercent(storeContext.default_cogs_bps)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted">Batch ID</dt>
                        <dd className="font-mono text-[11px] text-muted break-all">
                          {batch.id}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="bg-white rounded-3xl p-5 border border-border-soft space-y-3">
                    <div className="flex items-center gap-2 text-sm font-bold text-charcoal">
                      <Database className="w-4 h-4" />
                      Status Persistensi Reload-Safe
                    </div>
                    <ul className="space-y-1.5 text-xs text-ink">
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>
                          Transaksi ternormalisasi:{" "}
                          <strong className="font-mono">
                            {transactions.length}
                          </strong>
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>
                          Baris mentah menunggu normalisasi:{" "}
                          <strong className="font-mono">
                            {rawIngest && !rawIngest.canonical_ready
                              ? rawIngest.raw_rows_count
                              : 0}
                          </strong>
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>
                          Lampiran Shipping Evidence:{" "}
                          <strong className="font-mono">
                            {rawIngest?.evidence_images_count ?? 0}
                          </strong>
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>
                          SKU Price Updates tersimpan:{" "}
                          <strong className="font-mono">
                            {skuPriceUpdates.length}
                          </strong>
                        </span>
                      </li>
                    </ul>
                    {rawIngest &&
                      !rawIngest.canonical_ready &&
                      rawIngest.headers &&
                      rawIngest.headers.length > 0 && (
                        <div className="pt-1 flex flex-wrap gap-1.5">
                          {rawIngest.headers.map((h) => (
                            <span
                              key={h}
                              className="rounded-full bg-cream-soft border border-border-soft px-2 py-0.5 font-mono text-[10px] text-charcoal"
                            >
                              {h}
                            </span>
                          ))}
                        </div>
                      )}
                  </div>
                </div>

                {/* Normalized Transactions Preview */}
                <div className="bg-white rounded-3xl p-5 border border-border-soft overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h3 className="text-sm sm:text-base font-bold text-ink">
                      Pratinjau Settlement Transactions
                    </h3>
                    <span className="text-xs font-mono text-muted">
                      {Math.min(transactions.length, 25)} dari{" "}
                      {transactions.length} baris
                    </span>
                  </div>

                  {transactions.length === 0 ? (
                    <div className="rounded-2xl bg-cream/70 border border-border-soft p-4 text-xs sm:text-sm text-muted">
                      Batch ini menggunakan skema non-kanonik (
                      <strong className="text-ink">Schema Drift</strong>). Baris
                      mentah telah tersimpan aman di Neon dan akan dinormalisasi
                      saat alur agen dijalankan.
                    </div>
                  ) : (
                    <div className="overflow-x-auto -mx-2 px-2">
                      <table className="w-full min-w-[640px] text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-border-soft text-muted">
                            <th className="py-2 pr-4 font-semibold">Order ID</th>
                            <th className="py-2 pr-4 font-semibold">Platform</th>
                            <th className="py-2 pr-4 font-semibold">SKU</th>
                            <th className="py-2 pr-4 font-semibold text-right">
                              Gross
                            </th>
                            <th className="py-2 pr-4 font-semibold text-right">
                              Admin
                            </th>
                            <th className="py-2 pr-4 font-semibold text-right">
                              Ongkir
                            </th>
                            <th className="py-2 pr-4 font-semibold text-right">
                              Net Payout
                            </th>
                            <th className="py-2 font-semibold">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-soft/70 font-mono tabular-nums">
                          {transactions.slice(0, 25).map((tx) => (
                            <tr key={tx.id}>
                              <td className="py-2.5 pr-4 whitespace-nowrap text-ink font-medium">
                                {tx.order_id}
                              </td>
                              <td className="py-2.5 pr-4 whitespace-nowrap text-charcoal">
                                {tx.marketplace}
                              </td>
                              <td className="py-2.5 pr-4 whitespace-nowrap text-charcoal">
                                {tx.sku_code}
                              </td>
                              <td className="py-2.5 pr-4 text-right whitespace-nowrap">
                                {formatRupiah(tx.gross_amount_idr)}
                              </td>
                              <td className="py-2.5 pr-4 text-right whitespace-nowrap">
                                {formatRupiah(tx.admin_fee_idr)}
                              </td>
                              <td className="py-2.5 pr-4 text-right whitespace-nowrap">
                                {formatRupiah(tx.shipping_charged_idr)}
                              </td>
                              <td className="py-2.5 pr-4 text-right whitespace-nowrap text-ink font-semibold">
                                {formatRupiah(tx.net_payout_idr)}
                              </td>
                              <td className="py-2.5 whitespace-nowrap">
                                {tx.is_cod_return ? (
                                  <span className="inline-flex rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 text-[10px] font-sans font-semibold">
                                    COD Retur
                                  </span>
                                ) : tx.evidence_image_url ? (
                                  <span className="inline-flex rounded-full bg-lime text-ink px-2 py-0.5 text-[10px] font-sans font-semibold">
                                    Bukti Resi
                                  </span>
                                ) : (
                                  <span className="inline-flex rounded-full bg-cream-soft text-muted px-2 py-0.5 text-[10px] font-sans font-semibold">
                                    Normal
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === "margin" && (
              <SkuMarginTab
                transactions={transactions}
                findings={findings}
                skuPriceUpdates={skuPriceUpdates}
                storeContext={storeContext}
              />
            )}

            {activeTab === "audit" && <AuditTrailTab batchId={batch.id} />}
          </section>
        </main>
      </div>

      {/* Shipping Evidence Inspection Modal */}
      <ShippingEvidenceModal
        finding={inspectedFinding}
        transaction={inspectedTx}
        onClose={() => setInspectedFinding(null)}
      />
    </div>
  );
}
