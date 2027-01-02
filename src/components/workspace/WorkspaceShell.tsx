"use client";

import type { StoreRole } from "@/lib/session";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { AnimatePresence, m } from "framer-motion";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  Lock,
  Plus,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import {
  EASE_OUT_EXPO,
  MotionProvider,
} from "@/components/landing/LandingMotionProvider";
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
  type GateType,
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
  merchantReport: boolean;
  total_orders: number;
  gross_revenue_idr: number;
  detected_leakage_idr: number;
  status: BatchStatus;
  created_at: string;
}

export interface WorkspaceRawIngestMeta {
  headers?: string[];
  manualPhoto?: { order_id: string; url: string };
  raw_rows_count: number;
  evidence_images_count: number;
  canonical_ready: boolean;
}

export interface WorkspaceShellProps {
  merchantRole: StoreRole | null;
  batch: WorkspaceBatchMeta;
  storeContext: StoreContext;
  transactions: SettlementTransaction[];
  findings: AuditFinding[];
  deterministicSummary: DeterministicSummary | null;
  hitlApprovals: HitlApproval[];
  skuPriceUpdates: SkuPriceUpdate[];
  rawIngest: WorkspaceRawIngestMeta | null;
}

type WorkspaceTab = "findings" | "margin" | "audit" | "process";

const PMK37_THRESHOLD_IDR = 500_000_000;
const RADAR_MAX_SCALE_IDR = 600_000_000;

const GATE_ORDER: GateType[] = [
  "GATE_1_DISPUTE",
  "GATE_2_TAX_PMK37",
  "GATE_3_SKU_PRICING",
];

const GATE_SHORT_NAMES: Record<GateType, string> = {
  GATE_1_DISPUTE: "1. Surat Klaim",
  GATE_2_TAX_PMK37: "2. Surat Pajak",
  GATE_3_SKU_PRICING: "3. Harga Produk",
};

function getBatchStatusBadge(status: BatchStatus) {
  switch (status) {
    case "PROCESSING":
      return {
        label: "Menghitung",
        className: "bg-lime text-ink",
        dotClass: "bg-ink motion-safe:animate-pulse",
      };
    case "WAITING_HITL":
      return {
        label: "Menunggu Anda",
        className: "bg-charcoal text-lime",
        dotClass: "bg-lime",
      };
    case "COMPLETED":
      return {
        label: "Selesai",
        className: "bg-charcoal text-lime",
        dotClass: "bg-lime",
      };
    default:
      return {
        label: "Perlu Dicek",
        className: "bg-danger-soft text-danger border border-danger/30",
        dotClass: "bg-danger",
      };
  }
}

export function WorkspaceShell({
  merchantRole,
  batch,
  storeContext,
  transactions,
  findings,
  deterministicSummary,
  hitlApprovals,
  skuPriceUpdates,
  rawIngest,
}: WorkspaceShellProps) {
  const canDecide = merchantRole === null || merchantRole === "Owner";
  // A refreshed report can contain a pending approval before the drawer is interactive.
  const [reviewReady, setReviewReady] = useState(false);
  useEffect(() => setReviewReady(true), []);

  const [coreState, setCoreState] = useState<AgentCoreState>(() =>
    mapBatchStatusToAgentCoreState(batch.status)
  );
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(
    batch.status === "PROCESSING" ? "process" : "findings"
  );
  const [selectedGate, setSelectedGate] = useState<GateType | null>(null);
  const [optimisticApprovals, setOptimisticApprovals] =
    useState<HitlApproval[]>(hitlApprovals);
  const [inspectedFinding, setInspectedFinding] = useState<AuditFinding | null>(
    null
  );
  const tabRefs = useRef<Record<WorkspaceTab, HTMLButtonElement | null>>({
    findings: null,
    margin: null,
    audit: null,
    process: null,
  });

  // Sync when server refreshes approvals.
  const serverSignature = hitlApprovals
    .map((a) => `${a.id}:${a.proposal_version}:${a.proposal_hash}:${a.decision}:${a.generated_artifact_url ?? ""}`)
    .join("|");
  const [lastServerSig, setLastServerSig] = useState(serverSignature);
  if (serverSignature !== lastServerSig) {
    setLastServerSig(serverSignature);
    setOptimisticApprovals(hitlApprovals);
  }

  const orderedApprovals = useMemo(() => {
    const map = new Map<GateType, HitlApproval>();
    for (const a of optimisticApprovals) {
      map.set(a.gate_type, a);
    }
    return GATE_ORDER.map((g) => map.get(g)).filter(
      (item): item is HitlApproval => Boolean(item)
    );
  }, [optimisticApprovals]);

  const activeApproval = useMemo(
    () => orderedApprovals.find((a) => a.decision === "ACTIVE_PENDING") ?? null,
    [orderedApprovals]
  );

  const completedStepCount = useMemo(
    () =>
      orderedApprovals.filter(
        (a) =>
          a.decision === "APPROVED" ||
          a.decision === "EDITED" ||
          a.decision === "REJECTED"
      ).length,
    [orderedApprovals]
  );

  const effectiveBatchStatus: BatchStatus =
    orderedApprovals.length === 3 && completedStepCount === 3
      ? "COMPLETED"
      : batch.status;

  const activeGateLabel = activeApproval
    ? GATE_SHORT_NAMES[activeApproval.gate_type]
    : null;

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

  const statusBadge = getBatchStatusBadge(effectiveBatchStatus);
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

  const tabs: Array<{
    key: WorkspaceTab;
    label: string;
    count?: number;
    Icon: typeof FileSpreadsheet;
  }> = [
    {
      key: "findings",
      label: "Temuan Selisih",
      count: findings.length,
      Icon: FileSpreadsheet,
    },
    {
      key: "margin",
      label: "Harga Produk",
      count: effectiveSummary.eroded_sku_count || undefined,
      Icon: TrendingUp,
    },
    {
      key: "audit",
      label: "Riwayat & Bukti",
      Icon: Lock,
    },
    {
      key: "process",
      label: "Proses Sistem",
      Icon: Activity,
    },
  ];

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const keys = tabs.map((t) => t.key);
    const currentIndex = keys.indexOf(activeTab);
    let nextKey: WorkspaceTab | null = null;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      nextKey = keys[(currentIndex + 1) % keys.length];
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      nextKey = keys[(currentIndex - 1 + keys.length) % keys.length];
    } else if (event.key === "Home") {
      event.preventDefault();
      nextKey = keys[0];
    } else if (event.key === "End") {
      event.preventDefault();
      nextKey = keys[keys.length - 1];
    }
    if (nextKey) {
      setActiveTab(nextKey);
      tabRefs.current[nextKey]?.focus();
    }
  };

  const processing = effectiveBatchStatus === "PROCESSING";
  const resultsReady = Boolean(deterministicSummary) && !processing;
  const progressPct =
    orderedApprovals.length > 0
      ? Math.round((completedStepCount / orderedApprovals.length) * 100)
      : 0;

  return (
    <MotionProvider>
      <div className="min-h-screen overflow-x-clip bg-cream text-ink">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:inline-flex focus:min-h-[44px] focus:items-center focus:rounded-full focus:bg-charcoal focus:px-4 focus:text-sm focus:font-semibold focus:text-lime focus:outline-none focus:ring-2 focus:ring-lime"
        >
          Langsung ke konten utama
        </a>

        <header className="sticky top-0 z-30 border-b border-ink/20 bg-cream">
          <div className="mx-auto flex h-16 max-w-[1192px] items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <Link
                href="/"
                aria-label="Kembali ke beranda SettleGuard AI"
                className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full pr-2 text-sm font-extrabold text-ink transition-colors hover:text-charcoal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-ink text-lime">
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="hidden sm:inline">SettleGuard AI</span>
              </Link>
              <span className="hidden h-5 w-px bg-border-soft sm:inline-block" />
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate text-sm font-bold text-ink">
                  {batch.store_name}
                </span>
                <span
                  className={`hidden shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold sm:inline-flex ${statusBadge.className}`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${statusBadge.dotClass}`}
                    aria-hidden="true"
                  />
                  {statusBadge.label}
                </span>
              </div>
            </div>

            <Link
              href="/workspace"
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border border-charcoal/20 bg-white px-4 text-xs font-bold text-ink transition-colors hover:bg-cream-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cek Baru</span>
            </Link>
          </div>
        </header>

        <main
          id="main-content"
          className="mx-auto max-w-[1192px] space-y-8 px-4 py-8 sm:px-6 sm:py-10"
        >
          <section
            aria-label="Ringkasan hasil pengecekan"
            className="grid items-center gap-6 rounded-3xl border border-ink bg-white p-5 shadow-[4px_4px_0_var(--color-ink)] sm:p-8 lg:grid-cols-12"
          >
            <div className="space-y-6 lg:col-span-8 lg:min-w-0">
              <div className="space-y-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wide text-charcoal uppercase">
                  <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Potensi selisih biaya
                </p>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h1
                    aria-live="polite"
                    className="min-w-0 text-[clamp(1.8rem,8vw,3.65rem)] leading-tight font-extrabold tracking-[-0.05em] text-ink tabular-nums [overflow-wrap:anywhere]"
                  >
                    {resultsReady
                      ? formatRupiah(effectiveSummary.total_leakage_idr)
                      : processing
                        ? "Menghitung selisih…"
                        : "Hasil belum tersedia"}
                  </h1>
                  {resultsReady && (
                    <span className="text-xs font-semibold text-muted">
                      {effectiveBatchStatus === "COMPLETED" ? "Tinjauan selesai" :
                        batch.preset_type === "custom" ? "Perlu ditinjau" : "Data simulasi"}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-4 border-y border-border-soft py-5 sm:grid-cols-3">
                <div>
                  <p className="text-xs text-muted">Total penjualan</p>
                  <p className="mt-0.5 font-mono text-base font-bold text-ink tabular-nums [overflow-wrap:anywhere] sm:text-lg">
                    {formatRupiah(effectiveSummary.gross_revenue_idr)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted">Jumlah pesanan</p>
                  <p className="mt-0.5 font-mono text-base font-bold text-ink tabular-nums [overflow-wrap:anywhere] sm:text-lg">
                    {effectiveSummary.total_orders} pesanan
                  </p>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <p className="text-xs text-muted">Margin di bawah target</p>
                  <p className="mt-0.5 font-mono text-base font-bold text-ink tabular-nums [overflow-wrap:anywhere] sm:text-lg">
                    {resultsReady ? `${effectiveSummary.eroded_sku_count} produk` : "—"}
                  </p>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                  <span className="font-semibold text-charcoal">
                    Omzet simulasi terhadap ambang Rp500 juta
                  </span>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      effectiveSummary.tax_status === "EXCEEDED_THRESHOLD"
                        ? "text-danger"
                        : "text-ink"
                    }`}
                  >
                    {formatRupiah(effectiveSummary.ytd_total_revenue_idr)} (
                    {formatBpsPercent(thresholdBps)})
                  </span>
                </div>
                <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-cream-soft">
                  <m.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: markerLeftPct / 100 }}
                    transition={{ duration: 0.65, ease: EASE_OUT_EXPO }}
                    style={{ originX: 0 }}
                    className={`h-full w-full rounded-full ${
                      effectiveSummary.tax_status === "EXCEEDED_THRESHOLD"
                        ? "bg-danger"
                        : "bg-charcoal"
                    }`}
                  />
                </div>
              </div>
            </div>

            <div className="min-w-0 lg:col-span-4">
              <AgentCoreWrapper
                state={coreState}
                activeGateLabel={activeGateLabel}
              />
            </div>
          </section>

          {merchantRole && (
            <section aria-label="Sumber laporan" className="space-y-1 break-words rounded-2xl bg-white p-5 text-sm text-ink">
              <h2 className="font-bold">{batch.file_name} · {batch.total_orders} pesanan · {merchantRole}</h2>
              <p>Omzet sebelum laporan {formatRupiah(storeContext.ytd_prior_revenue_idr)} · Target margin {storeContext.target_margin_bps / 100}%</p>
              <p>Periksa sumber selisih di Temuan Selisih dan catatan keputusan di Riwayat &amp; Bukti.</p>
              {!canDecide && <p className="font-semibold">Hanya Owner yang dapat mengambil keputusan. Untuk meminta tinjauan, bagikan tautan halaman ini kepada Owner yang sudah memilih toko yang sama.</p>}
            </section>
          )}
          {rawIngest?.manualPhoto && (
            <details className="rounded-2xl bg-white p-5 text-sm">
              <summary className="cursor-pointer break-all font-bold">Bukti unggahan toko · Pesanan {rawIngest.manualPhoto.order_id}</summary>
              <p className="my-3">Untuk tinjauan manual. Foto belum diverifikasi dan tidak memengaruhi angka audit.</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="max-h-96 max-w-full" src={rawIngest.manualPhoto.url} alt="Bukti ongkir atau retur dari toko" />
            </details>
          )}

          <section
            aria-label="Progres peninjauan"
            className="flex flex-col justify-between gap-5 rounded-3xl bg-charcoal p-6 text-white sm:flex-row sm:items-center sm:p-7"
          >
            <div className="min-w-0 flex-1 space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono text-xs font-bold text-lime uppercase">
                  {orderedApprovals.length === 0
                    ? (processing ? "Pemeriksaan berjalan" : "Langkah belum tersedia")
                    : effectiveBatchStatus === "COMPLETED"
                      ? "Semua langkah selesai"
                      : `${completedStepCount} dari ${orderedApprovals.length} langkah selesai`}
                </span>
              </div>
              <p className="text-sm text-zinc-300">
                {orderedApprovals.length === 0
                  ? (processing && merchantRole === "Viewer"
                      ? "Muat ulang halaman setelah Owner atau Accountant selesai memproses laporan."
                      : processing
                      ? "Biarkan halaman ini terbuka. Hasil pemeriksaan akan muncul otomatis."
                      : "Buka tab proses untuk memeriksa status laporan.")
                  : activeApproval && !canDecide
                    ? "Menunggu keputusan Owner. Anda dapat membaca draf."
                    : activeApproval
                    ? `Langkah berikutnya: ${GATE_SHORT_NAMES[activeApproval.gate_type]}. Periksa bukti dan angkanya sebelum mengambil keputusan.`
                    : effectiveBatchStatus === "COMPLETED"
                      ? "Tinjauan selesai. Unduh hasil yang disetujui di bawah. Langkah yang dilewati tidak menghasilkan dokumen."
                      : "Data tinjauan belum lengkap. Muat ulang laporan untuk memeriksa status terbaru."}
              </p>

              {orderedApprovals.length > 0 && (
                <div aria-hidden className="h-2 w-full max-w-md overflow-hidden rounded-full bg-white/15">
                  <m.div
                    animate={{ scaleX: progressPct / 100 }}
                    transition={{ duration: 0.3, ease: EASE_OUT_EXPO }}
                    style={{ originX: 0 }}
                    className="h-full w-full rounded-full bg-lime"
                  />
                </div>
              )}

              {orderedApprovals.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {orderedApprovals.map((a) => {
                    const done =
                      a.decision === "APPROVED" ||
                      a.decision === "EDITED" ||
                      a.decision === "REJECTED";
                    const active = a.decision === "ACTIVE_PENDING";
                    return (
                      <button
                        key={a.id}
                        type="button"
                        disabled={!reviewReady}
                        onClick={() => setSelectedGate(a.gate_type)}
                        className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime ${
                          active
                            ? "border-lime bg-lime text-ink"
                            : done
                              ? "border-white/25 bg-white/10 text-white"
                              : "border-white/15 text-zinc-400"
                        }`}
                      >
                        {done && (
                          <CheckCircle2 className="h-3.5 w-3.5 text-lime" aria-hidden="true" />
                        )}
                        {GATE_SHORT_NAMES[a.gate_type]}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {activeApproval && canDecide && (
              <button
                type="button"
                disabled={!reviewReady}
                onClick={() => setSelectedGate(activeApproval.gate_type)}
                className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-full bg-lime px-6 text-sm font-bold text-ink transition-all hover:bg-lime-hover active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime"
              >
                <span>{reviewReady ? "Tinjau Langkah Berikutnya" : "Menyiapkan tinjauan…"}</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            )}
          </section>

          <HitlReviewDrawer
            canDecide={canDecide}
            jury={batch.thread_id.startsWith("sg-jury-")}
            approvals={optimisticApprovals}
            storeContext={storeContext}
            batchStatus={effectiveBatchStatus}
            merchantReport={batch.merchantReport}
            findings={findings}
            skuPriceUpdates={skuPriceUpdates}
            selectedGate={selectedGate}
            onSelectedGateChange={setSelectedGate}
            onOptimisticApprovalsChange={setOptimisticApprovals}
          />

          <section className="space-y-6 border-t border-border-soft pt-8">
            <div
              role="tablist"
              aria-label="Rincian hasil pengecekan"
              className="flex flex-wrap gap-2"
            >
              {tabs.map((tab) => {
                const Icon = tab.Icon;
                const active = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    ref={(el) => {
                      tabRefs.current[tab.key] = el;
                    }}
                    id={`tab-${tab.key}`}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    aria-controls={`panel-${tab.key}`}
                    tabIndex={active ? 0 : -1}
                    onKeyDown={handleTabKeyDown}
                    onClick={() => setActiveTab(tab.key)}
                    className={`relative inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal sm:text-sm ${
                      active
                        ? "text-lime"
                        : "bg-cream-soft text-charcoal hover:bg-border-soft"
                    }`}
                  >
                    {active && (
                      <m.span
                        layoutId="workspace-tab-pill"
                        transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full bg-charcoal"
                      />
                    )}
                    <Icon
                      className="relative z-10 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="relative z-10">{tab.label}</span>
                    {tab.count !== undefined && (
                      <span className="relative z-10 font-mono text-xs opacity-85">
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {activeTab !== "process" && (
              <AnimatePresence mode="wait" initial={false}>
                <m.div
                  key={activeTab}
                  id={`panel-${activeTab}`}
                  role="tabpanel"
                  aria-labelledby={`tab-${activeTab}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                >
                  {activeTab === "findings" && (
                    <FindingsAndRadarView
                      summary={effectiveSummary}
                      findings={findings}
                      onInspectEvidence={setInspectedFinding}
                      hideSummaryAndRadar
                    />
                  )}
                  {activeTab === "margin" && (
                    <SkuMarginTab
                      transactions={transactions}
                      findings={findings}
                      skuPriceUpdates={skuPriceUpdates}
                      storeContext={storeContext}
                      onJumpToSteps={() => setActiveTab("process")}
                    />
                  )}
                  {activeTab === "audit" && <AuditTrailTab batchId={batch.id} />}
                </m.div>
              </AnimatePresence>
            )}

            <div
              id="panel-process"
              role="tabpanel"
              aria-labelledby="tab-process"
              className={activeTab === "process" ? "block" : "hidden"}
            >
              {merchantRole === "Viewer" ?
                <p>Mode baca. Buka Riwayat &amp; Bukti untuk melihat catatan pemeriksaan.</p> :
              <LiveAgentConsole
                threadId={batch.thread_id}
                batchId={batch.id}
                initialStatus={batch.status}
                onStatusChange={setCoreState}
              />}
            </div>
          </section>
        </main>

        <ShippingEvidenceModal
          finding={inspectedFinding}
          transaction={inspectedTx}
          onClose={() => setInspectedFinding(null)}
        />
      </div>
    </MotionProvider>
  );
}
