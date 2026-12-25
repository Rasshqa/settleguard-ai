"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  FileCheck2,
  FileText,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
  Tag,
  X,
  XCircle,
} from "lucide-react";
import {
  formatBpsPercent,
  formatRupiah,
  type BatchStatus,
  type GateType,
  type HitlApproval,
  type HitlDecision,
  type StoreContext,
} from "@/lib/domain/types";

export interface HitlReviewDrawerProps {
  approvals: HitlApproval[];
  storeContext: StoreContext;
  batchStatus: BatchStatus;
}

type ResolvableDecision = "APPROVED" | "EDITED" | "REJECTED";

interface StoreProfileDraft {
  store_name: string;
  fictional_npwp: string;
  owner_name: string;
  address: string;
}

const GATE_ORDER: GateType[] = [
  "GATE_1_DISPUTE",
  "GATE_2_TAX_PMK37",
  "GATE_3_SKU_PRICING",
];

const GATE_META: Record<
  GateType,
  {
    step: string;
    label: string;
    shortLabel: string;
    regulation: string;
    downloadLabel: string;
    Icon: typeof FileText;
  }
> = {
  GATE_1_DISPUTE: {
    step: "01",
    label: "Dispute Pack",
    shortLabel: "Gate 1 · Banding",
    regulation: "Permen UMKM 3/2026 & Ongkir",
    downloadLabel: "Download Dispute Pack PDF",
    Icon: FileText,
  },
  GATE_2_TAX_PMK37: {
    step: "02",
    label: "Tax Declaration",
    shortLabel: "Gate 2 · Pajak",
    regulation: "PMK 37/2025 (PPh 22)",
    downloadLabel: "Download Tax Declaration PDF",
    Icon: FileCheck2,
  },
  GATE_3_SKU_PRICING: {
    step: "03",
    label: "SKU Price Update",
    shortLabel: "Gate 3 · Pricing",
    regulation: "Target Margin Lantai 15%",
    downloadLabel: "Export CSV (Ticket 06)",
    Icon: Tag,
  },
};

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asInt(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? Math.trunc(num) : 0;
}

function decisionBadge(decision: HitlDecision) {
  switch (decision) {
    case "ACTIVE_PENDING":
      return {
        label: "Aktif · Menunggu Review",
        className: "bg-lime text-ink border border-lime-hover",
        cardClass: "border-charcoal bg-white shadow-sm ring-1 ring-charcoal/10",
        Icon: Sparkles,
      };
    case "QUEUED_PENDING":
      return {
        label: "Antrean",
        className: "bg-cream-soft text-muted border border-border-soft",
        cardClass: "border-border-soft bg-cream/60",
        Icon: Clock,
      };
    case "APPROVED":
      return {
        label: "Approved",
        className: "bg-emerald-50 text-emerald-800 border border-emerald-200",
        cardClass: "border-emerald-200 bg-white",
        Icon: CheckCircle2,
      };
    case "EDITED":
      return {
        label: "Edited & Approved",
        className: "bg-sky-50 text-sky-800 border border-sky-200",
        cardClass: "border-sky-200 bg-white",
        Icon: Edit3,
      };
    case "REJECTED":
      return {
        label: "Rejected",
        className: "bg-rose-50 text-rose-800 border border-rose-200",
        cardClass: "border-rose-200 bg-white/90",
        Icon: XCircle,
      };
  }
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `hitl-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function getInitialStoreProfile(
  approval: HitlApproval,
  fallbackStore: StoreContext
): StoreProfileDraft {
  const payload = asObject(approval.final_payload ?? approval.proposed_payload);
  const profile = asObject(payload.store_profile);
  return {
    store_name:
      typeof profile.store_name === "string" && profile.store_name.trim()
        ? profile.store_name
        : fallbackStore.store_name,
    fictional_npwp:
      typeof profile.fictional_npwp === "string" && profile.fictional_npwp.trim()
        ? profile.fictional_npwp
        : fallbackStore.fictional_npwp,
    owner_name:
      typeof profile.owner_name === "string" && profile.owner_name.trim()
        ? profile.owner_name
        : fallbackStore.owner_name,
    address:
      typeof profile.address === "string" && profile.address.trim()
        ? profile.address
        : fallbackStore.address,
  };
}

function getInitialNarrative(approval: HitlApproval): string {
  const payload = asObject(approval.final_payload ?? approval.proposed_payload);
  return typeof payload.narrative_text === "string" ? payload.narrative_text : "";
}

export function HitlReviewDrawer({
  approvals,
  storeContext,
  batchStatus,
}: HitlReviewDrawerProps) {
  const router = useRouter();
  const [selectedGate, setSelectedGate] = useState<GateType | null>(null);
  const [narrative, setNarrative] = useState("");
  const [storeProfile, setStoreProfile] = useState<StoreProfileDraft>({
    store_name: storeContext.store_name,
    fictional_npwp: storeContext.fictional_npwp,
    owner_name: storeContext.owner_name,
    address: storeContext.address,
  });
  const [reviewerNote, setReviewerNote] = useState("");
  const [submittingDecision, setSubmittingDecision] =
    useState<ResolvableDecision | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Cache Idempotency-Key per action attempt so rapid double-clicks reuse the exact same key.
  const idempotencyRef = useRef<{ signature: string; key: string } | null>(null);

  const orderedApprovals = useMemo(() => {
    const byGate = new Map<GateType, HitlApproval>();
    for (const a of approvals) {
      byGate.set(a.gate_type, a);
    }
    return GATE_ORDER.map((g) => byGate.get(g)).filter(
      (item): item is HitlApproval => Boolean(item)
    );
  }, [approvals]);

  const activeApproval = useMemo(() => {
    if (!selectedGate) return null;
    return orderedApprovals.find((a) => a.gate_type === selectedGate) ?? null;
  }, [orderedApprovals, selectedGate]);

  // Seed editor fields when opening a gate drawer.
  useEffect(() => {
    if (!activeApproval) return;
    setNarrative(getInitialNarrative(activeApproval));
    setStoreProfile(getInitialStoreProfile(activeApproval, storeContext));
    setReviewerNote(activeApproval.reviewer_note ?? "");
    setErrorMsg(null);
    setSuccessMsg(null);
    idempotencyRef.current = null;
  }, [activeApproval, storeContext]);

  // Close on Escape key.
  useEffect(() => {
    if (!selectedGate) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedGate(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedGate]);

  const activeBaselineNarrative = activeApproval
    ? getInitialNarrative(activeApproval)
    : "";
  const activeBaselineProfile = activeApproval
    ? getInitialStoreProfile(activeApproval, storeContext)
    : null;

  const isDirty = useMemo(() => {
    if (!activeApproval || activeApproval.decision !== "ACTIVE_PENDING") {
      return false;
    }
    if (narrative.trim() !== activeBaselineNarrative.trim()) {
      return true;
    }
    if (activeApproval.gate_type === "GATE_2_TAX_PMK37" && activeBaselineProfile) {
      return (
        storeProfile.store_name.trim() !== activeBaselineProfile.store_name.trim() ||
        storeProfile.fictional_npwp.trim() !==
          activeBaselineProfile.fictional_npwp.trim() ||
        storeProfile.owner_name.trim() !== activeBaselineProfile.owner_name.trim() ||
        storeProfile.address.trim() !== activeBaselineProfile.address.trim()
      );
    }
    return false;
  }, [
    activeApproval,
    narrative,
    activeBaselineNarrative,
    storeProfile,
    activeBaselineProfile,
  ]);

  async function handleResolve(decision: ResolvableDecision) {
    if (!activeApproval || submittingDecision) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    const editedPayload: Record<string, unknown> | undefined =
      decision === "EDITED"
        ? activeApproval.gate_type === "GATE_2_TAX_PMK37"
          ? {
              narrative_text: narrative.trim(),
              store_profile: {
                store_name: storeProfile.store_name.trim(),
                fictional_npwp: storeProfile.fictional_npwp.trim(),
                owner_name: storeProfile.owner_name.trim(),
                address: storeProfile.address.trim(),
              },
            }
          : {
              narrative_text: narrative.trim(),
            }
        : undefined;

    const requestBody = {
      decision,
      ...(editedPayload ? { edited_payload: editedPayload } : {}),
      ...(reviewerNote.trim() ? { reviewer_note: reviewerNote.trim() } : {}),
    };

    const signature = JSON.stringify({
      id: activeApproval.id,
      body: requestBody,
    });
    if (
      !idempotencyRef.current ||
      idempotencyRef.current.signature !== signature
    ) {
      idempotencyRef.current = {
        signature,
        key: generateIdempotencyKey(),
      };
    }

    setSubmittingDecision(decision);
    try {
      const res = await fetch(
        `/api/v1/hitl/${encodeURIComponent(activeApproval.id)}/resolve`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyRef.current.key,
          },
          body: JSON.stringify(requestBody),
        }
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "Gagal menyimpan keputusan HITL Gate.");
      }

      if (decision === "REJECTED") {
        setSuccessMsg(
          data.idempotent_replay
            ? "Keputusan penolakan sudah tercatat sebelumnya (idempotent replay)."
            : "Gate ditolak & dilewati. Alur otomatis berlanjut ke gate berikutnya."
        );
      } else if (decision === "EDITED") {
        setSuccessMsg(
          data.idempotent_replay
            ? "Perubahan sudah tersimpan sebelumnya (idempotent replay)."
            : "Edit disimpan, diff tercatat di Audit Chain, dan PDF siap diunduh."
        );
      } else {
        setSuccessMsg(
          data.idempotent_replay
            ? "Gate sudah disetujui sebelumnya (idempotent replay)."
            : "Gate disetujui & dokumen PDF siap diunduh dari Neon."
        );
      }

      router.refresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Terjadi kesalahan jaringan saat memproses gate."
      );
    } finally {
      setSubmittingDecision(null);
    }
  }

  function renderCardSummary(approval: HitlApproval): string {
    const payload = asObject(approval.final_payload ?? approval.proposed_payload);
    const nums = asObject(payload.structured_numbers);
    if (approval.gate_type === "GATE_1_DISPUTE") {
      return `Klaim: ${formatRupiah(asInt(nums.total_leakage_idr))}`;
    }
    if (approval.gate_type === "GATE_2_TAX_PMK37") {
      return `YTD: ${formatRupiah(asInt(nums.ytd_total_revenue_idr))}`;
    }
    return `${asInt(nums.eroded_sku_count)} SKU tererosi`;
  }

  const activePayload = activeApproval
    ? asObject(activeApproval.final_payload ?? activeApproval.proposed_payload)
    : {};
  const activeStructured = asObject(activePayload.structured_numbers);
  const activeVerifier = asObject(
    activeApproval?.proposed_payload?.verifier_status ??
      activePayload.verifier_status
  );
  const activeDownloadUrl =
    activeApproval?.generated_artifact_url &&
    (activeApproval.decision === "APPROVED" ||
      activeApproval.decision === "EDITED")
      ? activeApproval.generated_artifact_url
      : null;
  const activeSkuItems = Array.isArray(activeStructured.sku_items)
    ? (activeStructured.sku_items as Array<Record<string, unknown>>)
    : [];
  const activeDiffEntries = activeApproval?.human_override_diff
    ? Object.entries(activeApproval.human_override_diff)
    : [];
  const canActOnGate =
    activeApproval?.decision === "ACTIVE_PENDING" &&
    (activeApproval.gate_type === "GATE_1_DISPUTE" ||
      activeApproval.gate_type === "GATE_2_TAX_PMK37");

  return (
    <section
      aria-label="HITL Approval Gates"
      className="bg-white rounded-3xl p-5 sm:p-6 border border-border-soft space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-ink flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-charcoal" />
            3-Step Human-in-the-Loop (HITL) Action Gates
          </h2>
          <p className="text-xs text-muted mt-0.5">
            Tinjau, edit narasi/identitas toko, setujui untuk generate PDF on-the-fly, atau tolak untuk lanjut ke gate berikutnya.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-full bg-cream-soft border border-border-soft px-3 py-1 text-[11px] font-mono text-charcoal">
          Batch: {batchStatus}
        </span>
      </div>

      {orderedApprovals.length === 0 ? (
        <div className="rounded-2xl bg-cream/70 border border-border-soft p-5 text-sm text-muted flex items-center gap-3">
          <Clock className="w-4 h-4 text-charcoal shrink-0" />
          <span>
            Draf 3 gerbang HITL akan muncul otomatis setelah agen menyelesaikan audit deterministik &amp; Neuro-Symbolic Verifier.
          </span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {orderedApprovals.map((approval) => {
            const meta = GATE_META[approval.gate_type];
            const badge = decisionBadge(approval.decision);
            const Icon = meta.Icon;
            const BadgeIcon = badge.Icon;
            const showDownload =
              (approval.gate_type === "GATE_1_DISPUTE" ||
                approval.gate_type === "GATE_2_TAX_PMK37") &&
              (approval.decision === "APPROVED" ||
                approval.decision === "EDITED") &&
              Boolean(approval.generated_artifact_url);

            return (
              <div
                key={approval.id}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-4 transition-colors ${badge.cardClass}`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center justify-center w-7 h-7 rounded-xl bg-charcoal text-lime font-mono text-xs font-bold shrink-0">
                        {meta.step}
                      </span>
                      <div>
                        <div className="text-sm font-bold text-ink leading-tight">
                          {meta.label}
                        </div>
                        <div className="text-[11px] text-muted">
                          {meta.regulation}
                        </div>
                      </div>
                    </div>
                    <Icon className="w-4 h-4 text-muted shrink-0" />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.className}`}
                    >
                      <BadgeIcon className="w-3 h-3" />
                      {badge.label}
                    </span>
                  </div>

                  <div className="rounded-xl bg-cream/80 border border-border-soft/70 px-3 py-2 font-mono text-xs text-ink tabular-nums">
                    {renderCardSummary(approval)}
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedGate(approval.gate_type)}
                    className={`w-full min-h-[42px] rounded-xl px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
                      approval.decision === "ACTIVE_PENDING"
                        ? "bg-charcoal text-lime hover:bg-charcoal-deep"
                        : "bg-cream-soft text-ink hover:bg-border-soft/60 border border-border-soft"
                    }`}
                  >
                    {approval.decision === "ACTIVE_PENDING"
                      ? approval.gate_type === "GATE_3_SKU_PRICING"
                        ? "Pratinjau Gate 3"
                        : "Review & Eksekusi"
                      : approval.decision === "QUEUED_PENDING"
                        ? "Pratinjau Draf"
                        : "Lihat Detail"}
                  </button>

                  {showDownload && approval.generated_artifact_url && (
                    <a
                      href={approval.generated_artifact_url}
                      className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-lime text-ink hover:bg-lime-hover px-3 py-1.5 text-xs font-bold transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {meta.downloadLabel}
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Slide-over Review Drawer / Modal */}
      {activeApproval && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Review ${GATE_META[activeApproval.gate_type].label}`}
        >
          <div
            className="fixed inset-0 bg-charcoal/50 backdrop-blur-[2px]"
            onClick={() => setSelectedGate(null)}
          />

          <aside className="relative z-10 w-full max-w-xl h-full bg-cream border-l border-border-soft shadow-2xl flex flex-col">
            {/* Drawer Header */}
            <div className="px-5 sm:px-6 py-4 bg-charcoal text-white flex items-start justify-between gap-4 shrink-0">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex rounded-full bg-lime text-ink px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                    {GATE_META[activeApproval.gate_type].shortLabel}
                  </span>
                  <span className="text-[11px] font-mono text-zinc-300">
                    {activeApproval.decision}
                  </span>
                </div>
                <h3 className="text-lg font-extrabold tracking-tight">
                  {String(
                    activePayload.title ??
                      GATE_META[activeApproval.gate_type].label
                  )}
                </h3>
                <p className="text-[11px] text-zinc-400 font-mono break-all">
                  approval_id: {activeApproval.id}
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup panel review"
                onClick={() => setSelectedGate(null)}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Drawer Body */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
              {/* Verifier Badge */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-1 text-xs font-bold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Neuro-Symbolic Verifier: Rp0 Diff
                </span>
                {Boolean(activeVerifier.fallback_used) && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 px-3 py-1 text-xs font-semibold">
                    Deterministic Fallback
                  </span>
                )}
              </div>

              {/* Feedback Banners */}
              {errorMsg && (
                <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-900 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}
              {successMsg && (
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-900 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{successMsg}</span>
                </div>
              )}

              {/* Gate 1 Content */}
              {activeApproval.gate_type === "GATE_1_DISPUTE" && (
                <>
                  <div className="rounded-2xl bg-white border border-border-soft p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-muted">
                        Angka Terverifikasi (Read-Only)
                      </span>
                      <Lock className="w-3.5 h-3.5 text-muted" />
                    </div>
                    <dl className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
                      <div>
                        <dt className="font-sans text-[11px] text-muted">
                          Total Kebocoran / Klaim
                        </dt>
                        <dd className="text-sm font-bold text-ink">
                          {formatRupiah(asInt(activeStructured.total_leakage_idr))}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-sans text-[11px] text-muted">
                          Gross Batch ({asInt(activeStructured.total_orders)} order)
                        </dt>
                        <dd className="text-sm font-semibold text-charcoal">
                          {formatRupiah(asInt(activeStructured.gross_revenue_idr))}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-sans text-[11px] text-muted">
                          Diskon Admin UMKM
                        </dt>
                        <dd className="text-ink">
                          {formatRupiah(
                            asInt(activeStructured.admin_discount_leakage_idr)
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-sans text-[11px] text-muted">
                          Retur COD / Selisih Ongkir
                        </dt>
                        <dd className="text-ink">
                          {formatRupiah(
                            asInt(activeStructured.cod_return_leakage_idr)
                          )}{" "}
                          /{" "}
                          {formatRupiah(
                            asInt(activeStructured.shipping_discrepancy_idr)
                          )}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="gate1-narrative"
                        className="text-xs font-bold text-ink"
                      >
                        Narasi Surat Banding
                      </label>
                      {isDirty && (
                        <span className="text-[11px] font-semibold text-sky-700">
                          Ada perubahan draf
                        </span>
                      )}
                    </div>
                    <textarea
                      id="gate1-narrative"
                      rows={8}
                      value={narrative}
                      onChange={(e) => setNarrative(e.target.value)}
                      readOnly={!canActOnGate}
                      className={`w-full rounded-2xl border p-3.5 text-sm leading-relaxed text-ink focus:outline-none focus:ring-2 focus:ring-charcoal/20 ${
                        canActOnGate
                          ? "bg-white border-border-soft"
                          : "bg-cream-soft/70 border-border-soft text-charcoal"
                      }`}
                    />
                  </div>
                </>
              )}

              {/* Gate 2 Content */}
              {activeApproval.gate_type === "GATE_2_TAX_PMK37" && (
                <>
                  <div className="rounded-2xl bg-white border border-border-soft p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-muted">
                        Kalkulasi Pajak PMK 37/2025 (Read-Only)
                      </span>
                      <Lock className="w-3.5 h-3.5 text-muted" />
                    </div>
                    <dl className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
                      <div>
                        <dt className="font-sans text-[11px] text-muted">
                          Total Omzet YTD
                        </dt>
                        <dd className="text-sm font-bold text-ink">
                          {formatRupiah(
                            asInt(activeStructured.ytd_total_revenue_idr)
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-sans text-[11px] text-muted">
                          Estimasi PPh 22 (0,5%)
                        </dt>
                        <dd className="text-sm font-bold text-ink">
                          {formatRupiah(
                            asInt(activeStructured.estimated_pph22_idr)
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-sans text-[11px] text-muted">
                          YTD Prior / Batch Gross
                        </dt>
                        <dd className="text-ink">
                          {formatRupiah(
                            asInt(activeStructured.ytd_prior_revenue_idr)
                          )}{" "}
                          /{" "}
                          {formatRupiah(
                            asInt(activeStructured.batch_gross_revenue_idr)
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-sans text-[11px] text-muted">
                          Status Ambang Batas
                        </dt>
                        <dd className="font-bold text-charcoal">
                          {String(activeStructured.tax_status ?? "SAFE")}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="rounded-2xl bg-white border border-border-soft p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-ink">
                        Identitas Toko Fiktif (Surat Pernyataan)
                      </span>
                      {isDirty && (
                        <span className="text-[11px] font-semibold text-sky-700">
                          Ada perubahan draf
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label
                          htmlFor="gate2-store-name"
                          className="text-[11px] font-semibold text-muted"
                        >
                          Nama Toko
                        </label>
                        <input
                          id="gate2-store-name"
                          type="text"
                          value={storeProfile.store_name}
                          onChange={(e) =>
                            setStoreProfile((prev) => ({
                              ...prev,
                              store_name: e.target.value,
                            }))
                          }
                          readOnly={!canActOnGate}
                          className="w-full min-h-[40px] rounded-xl border border-border-soft bg-cream/40 px-3 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-charcoal/20"
                        />
                      </div>
                      <div className="space-y-1">
                        <label
                          htmlFor="gate2-npwp"
                          className="text-[11px] font-semibold text-muted"
                        >
                          NPWP Fiktif
                        </label>
                        <input
                          id="gate2-npwp"
                          type="text"
                          value={storeProfile.fictional_npwp}
                          onChange={(e) =>
                            setStoreProfile((prev) => ({
                              ...prev,
                              fictional_npwp: e.target.value,
                            }))
                          }
                          readOnly={!canActOnGate}
                          className="w-full min-h-[40px] rounded-xl border border-border-soft bg-cream/40 px-3 text-xs font-mono text-ink focus:outline-none focus:ring-2 focus:ring-charcoal/20"
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <label
                          htmlFor="gate2-owner"
                          className="text-[11px] font-semibold text-muted"
                        >
                          Nama Pemilik (Sintetis)
                        </label>
                        <input
                          id="gate2-owner"
                          type="text"
                          value={storeProfile.owner_name}
                          onChange={(e) =>
                            setStoreProfile((prev) => ({
                              ...prev,
                              owner_name: e.target.value,
                            }))
                          }
                          readOnly={!canActOnGate}
                          className="w-full min-h-[40px] rounded-xl border border-border-soft bg-cream/40 px-3 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-charcoal/20"
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <label
                          htmlFor="gate2-address"
                          className="text-[11px] font-semibold text-muted"
                        >
                          Alamat Usaha
                        </label>
                        <input
                          id="gate2-address"
                          type="text"
                          value={storeProfile.address}
                          onChange={(e) =>
                            setStoreProfile((prev) => ({
                              ...prev,
                              address: e.target.value,
                            }))
                          }
                          readOnly={!canActOnGate}
                          className="w-full min-h-[40px] rounded-xl border border-border-soft bg-cream/40 px-3 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-charcoal/20"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="gate2-narrative"
                      className="text-xs font-bold text-ink"
                    >
                      Teks Pernyataan PMK 37/2025
                    </label>
                    <textarea
                      id="gate2-narrative"
                      rows={6}
                      value={narrative}
                      onChange={(e) => setNarrative(e.target.value)}
                      readOnly={!canActOnGate}
                      className={`w-full rounded-2xl border p-3.5 text-sm leading-relaxed text-ink focus:outline-none focus:ring-2 focus:ring-charcoal/20 ${
                        canActOnGate
                          ? "bg-white border-border-soft"
                          : "bg-cream-soft/70 border-border-soft text-charcoal"
                      }`}
                    />
                  </div>
                </>
              )}

              {/* Gate 3 Preview (Ticket 06 delivers interactive pricing editor + CSV export) */}
              {activeApproval.gate_type === "GATE_3_SKU_PRICING" && (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900">
                    Editor interaktif harga SKU &amp; ekspor CSV tersedia pada{" "}
                    <strong>Ticket 06</strong>. Draf terverifikasi berikut ditampilkan dalam mode pratinjau.
                  </div>

                  <div className="rounded-2xl bg-white border border-border-soft overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-cream-soft text-muted">
                          <tr>
                            <th className="py-2 px-3 font-semibold">SKU</th>
                            <th className="py-2 px-3 font-semibold text-right">
                              Saat Ini
                            </th>
                            <th className="py-2 px-3 font-semibold text-right">
                              Margin
                            </th>
                            <th className="py-2 px-3 font-semibold text-right">
                              Rekomendasi
                            </th>
                            <th className="py-2 px-3 font-semibold text-right">
                              Proyeksi
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-soft font-mono tabular-nums">
                          {activeSkuItems.length === 0 ? (
                            <tr>
                              <td
                                colSpan={5}
                                className="py-4 px-3 text-center font-sans text-muted"
                              >
                                Tidak ada SKU tererosi pada batch ini.
                              </td>
                            </tr>
                          ) : (
                            activeSkuItems.map((item, idx) => (
                              <tr key={`${String(item.sku_code)}-${idx}`}>
                                <td className="py-2 px-3 font-semibold text-ink">
                                  {String(item.sku_code)}
                                </td>
                                <td className="py-2 px-3 text-right">
                                  {formatRupiah(asInt(item.current_price_idr))}
                                </td>
                                <td className="py-2 px-3 text-right text-rose-700">
                                  {formatBpsPercent(
                                    asInt(item.current_margin_bps)
                                  )}
                                </td>
                                <td className="py-2 px-3 text-right font-bold text-ink">
                                  {formatRupiah(
                                    asInt(item.recommended_price_idr)
                                  )}
                                </td>
                                <td className="py-2 px-3 text-right text-emerald-700">
                                  {formatBpsPercent(
                                    asInt(item.projected_margin_bps)
                                  )}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* Reviewer Note */}
              <div className="space-y-1.5">
                <label
                  htmlFor="hitl-reviewer-note"
                  className="text-xs font-bold text-ink"
                >
                  Catatan Peninjau (Opsional)
                </label>
                <textarea
                  id="hitl-reviewer-note"
                  rows={2}
                  maxLength={1000}
                  value={reviewerNote}
                  onChange={(e) => setReviewerNote(e.target.value)}
                  readOnly={!canActOnGate}
                  placeholder="Contoh: Sudah diverifikasi bersama bukti resi & faktur."
                  className="w-full rounded-2xl border border-border-soft bg-white p-3 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-charcoal/20"
                />
              </div>

              {/* Human Override Diff Viewer (when already resolved as EDITED) */}
              {activeApproval.decision === "EDITED" &&
                activeDiffEntries.length > 0 && (
                  <div className="rounded-2xl bg-sky-50/70 border border-sky-200 p-4 space-y-2">
                    <div className="text-xs font-bold text-sky-900">
                      Human Override Diff (Tercatat di Audit Chain)
                    </div>
                    <ul className="space-y-2 text-[11px] font-mono">
                      {activeDiffEntries.map(([field, delta]) => {
                        const pair = asObject(delta);
                        return (
                          <li
                            key={field}
                            className="rounded-xl bg-white border border-sky-100 p-2.5 space-y-1"
                          >
                            <div className="font-bold text-sky-900">{field}</div>
                            <div className="text-rose-700 line-through break-words">
                              {String(pair.before ?? "-")}
                            </div>
                            <div className="text-emerald-800 break-words">
                              {String(pair.after ?? "-")}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
            </div>

            {/* Sticky Drawer Action Footer */}
            <div className="px-5 sm:px-6 py-4 bg-white border-t border-border-soft space-y-2.5 shrink-0">
              {canActOnGate && (
                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    disabled={Boolean(submittingDecision)}
                    onClick={() => handleResolve("APPROVED")}
                    className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-charcoal text-lime hover:bg-charcoal-deep disabled:opacity-60 px-4 py-2 text-xs font-bold cursor-pointer"
                  >
                    {submittingDecision === "APPROVED" ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                    Approve &amp; Eksekusi
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(submittingDecision)}
                    onClick={() => handleResolve("EDITED")}
                    className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-lime text-ink hover:bg-lime-hover disabled:opacity-60 px-4 py-2 text-xs font-bold cursor-pointer"
                  >
                    {submittingDecision === "EDITED" ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Edit3 className="w-4 h-4" />
                    )}
                    Simpan Edit &amp; Approve
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(submittingDecision)}
                    onClick={() => handleResolve("REJECTED")}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-white text-rose-700 border border-rose-200 hover:bg-rose-50 disabled:opacity-60 px-4 py-2 text-xs font-bold cursor-pointer"
                  >
                    {submittingDecision === "REJECTED" ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <XCircle className="w-4 h-4" />
                    )}
                    Reject
                  </button>
                </div>
              )}

              {activeDownloadUrl && (
                <a
                  href={activeDownloadUrl}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-lime text-ink hover:bg-lime-hover px-4 py-2.5 text-sm font-bold transition-colors"
                >
                  <Download className="w-4 h-4" />
                  {GATE_META[activeApproval.gate_type].downloadLabel}
                </a>
              )}

              {!canActOnGate && !activeDownloadUrl && (
                <div className="text-xs text-muted text-center py-1">
                  {activeApproval.decision === "REJECTED"
                    ? "Gate ini ditolak sehingga dokumen PDF tidak dihasilkan."
                    : activeApproval.decision === "QUEUED_PENDING"
                      ? "Selesaikan gate sebelumnya terlebih dahulu untuk mengaktifkan eksekusi."
                      : "Mode pratinjau saja."}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </section>
  );
}
