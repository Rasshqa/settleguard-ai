"use client";

import { simulationProfile } from "@/lib/merchant/simulation-profile";
import { canonicalJson, revisionContent } from "@/lib/hitl/canonical";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, m } from "framer-motion";
import {
  AlertCircle,
  ArrowRightCircle,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  FileCheck2,
  FileText,
  Loader2,
  Lock,
  ShieldCheck,
  Tag,
  X,
  XCircle,
} from "lucide-react";
import { EASE_OUT_EXPO } from "@/components/landing/LandingMotionProvider";
import {
  formatBpsPercent,
  formatRupiah,
  type AuditFinding,
  type BatchStatus,
  type GateType,
  type HitlApproval,
  type HitlDecision,
  type SkuPriceUpdate,
  type StoreContext,
} from "@/lib/domain/types";
import {
  DEFAULT_TARGET_MARGIN_BPS,
  SHOPEE_DISCOUNTED_ADMIN_BPS,
  computeProjectedMarginBps,
} from "@/lib/rules/audit-rules";

export interface HitlReviewDrawerProps {
  canDecide: boolean;
  jury?: boolean;
  approvals: HitlApproval[];
  storeContext: StoreContext;
  batchStatus: BatchStatus;
  merchantReport: boolean;
  findings?: AuditFinding[];
  skuPriceUpdates?: SkuPriceUpdate[];
  selectedGate?: GateType | null;
  onSelectedGateChange?: (gate: GateType | null) => void;
  onOptimisticApprovalsChange?: (nextApprovals: HitlApproval[]) => void;
}

type ResolvableDecision = "APPROVED" | "EDITED" | "REJECTED";

interface StoreProfileDraft {
  store_name: string;
  fictional_npwp: string;
  owner_name: string;
  address: string;
}

interface ActionableErrorState {
  message: string;
  fix: string;
  retryDecision?: ResolvableDecision;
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
    step: "1",
    label: "Surat Klaim Marketplace",
    shortLabel: "Langkah 1 · Klaim",
    regulation: "Potongan admin & selisih ongkir",
    downloadLabel: "Unduh Surat Klaim (PDF)",
    Icon: FileText,
  },
  GATE_2_TAX_PMK37: {
    step: "2",
    label: "Surat Pernyataan Pajak",
    shortLabel: "Langkah 2 · Pajak",
    regulation: "Batas omzet Rp500 juta (PMK 37/2025)",
    downloadLabel: "Unduh Surat Pajak (PDF)",
    Icon: FileCheck2,
  },
  GATE_3_SKU_PRICING: {
    step: "3",
    label: "Pembaruan Harga Produk",
    shortLabel: "Langkah 3 · Harga",
    regulation: "Target margin sesuai laporan",
    downloadLabel: "Unduh Daftar Harga (CSV)",
    Icon: Tag,
  },
};

function eventPreventAndFocus(e: KeyboardEvent, target: HTMLElement) {
  e.preventDefault();
  target.focus();
}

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
        label: "Siap Ditinjau",
        className: "bg-lime text-ink border border-lime-hover",
        cardClass: "border-charcoal bg-white",
        Icon: ArrowRightCircle,
      };
    case "QUEUED_PENDING":
      return {
        label: "Menunggu Giliran",
        className: "bg-cream-soft text-muted border border-border-soft",
        cardClass: "border-border-soft bg-cream/60",
        Icon: Clock,
      };
    case "APPROVED":
      return {
        label: "Disetujui",
        className: "bg-charcoal text-lime border border-charcoal",
        cardClass: "border-charcoal/25 bg-white",
        Icon: CheckCircle2,
      };
    case "EDITED":
      return {
        label: "Diubah & Disetujui",
        className: "bg-charcoal text-lime border border-charcoal",
        cardClass: "border-charcoal/25 bg-white",
        Icon: Edit3,
      };
    case "REJECTED":
      return {
        label: "Dilewati",
        className: "bg-danger-soft text-danger border border-danger/30",
        cardClass: "border-danger/30 bg-white",
        Icon: XCircle,
      };
  }
}

function decisionText(decision: HitlDecision): string {
  switch (decision) {
    case "ACTIVE_PENDING":
      return "Siap ditinjau";
    case "QUEUED_PENDING":
      return "Menunggu giliran";
    case "APPROVED":
      return "Disetujui";
    case "EDITED":
      return "Diubah & disetujui";
    case "REJECTED":
      return "Dilewati";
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

function getInitialSkuPrices(
  approval: HitlApproval,
  persistedUpdates: SkuPriceUpdate[]
): Record<string, string> {
  const prices: Record<string, string> = {};
  if (
    approval.gate_type === "GATE_3_SKU_PRICING" &&
    persistedUpdates.length > 0 &&
    (approval.decision === "APPROVED" || approval.decision === "EDITED")
  ) {
    for (const row of persistedUpdates) {
      prices[row.sku_code] = String(row.approved_price_idr);
    }
    return prices;
  }

  const payload = asObject(approval.final_payload ?? approval.proposed_payload);
  const savedMap = asObject(payload.sku_prices);
  const structured = asObject(payload.structured_numbers);
  const skuItems = Array.isArray(structured.sku_items)
    ? (structured.sku_items as Array<Record<string, unknown>>)
    : [];

  for (const item of skuItems) {
    const code = String(item.sku_code ?? "").trim();
    if (!code) continue;
    const savedVal = savedMap[code];
    const initialInt =
      typeof savedVal === "number" && Number.isFinite(savedVal)
        ? Math.trunc(savedVal)
        : asInt(item.recommended_price_idr);
    prices[code] = String(initialInt);
  }
  return prices;
}

export function HitlReviewDrawer({
  canDecide,
  jury = false,
  approvals,
  storeContext,
  batchStatus,
  merchantReport,
  findings = [],
  skuPriceUpdates = [],
  selectedGate: controlledGate,
  onSelectedGateChange,
  onOptimisticApprovalsChange,
}: HitlReviewDrawerProps) {
  const router = useRouter();
  const [internalGate, setInternalGate] = useState<GateType | null>(null);
  const selectedGate =
    controlledGate !== undefined ? controlledGate : internalGate;
  const setSelectedGate = (gate: GateType | null) => {
    setInternalGate(gate);
    onSelectedGateChange?.(gate);
  };

  const [localApprovals, setLocalApprovals] = useState<HitlApproval[]>(approvals);
  useEffect(() => {
    setLocalApprovals(approvals);
  }, [approvals]);

  const [narrative, setNarrative] = useState("");
  const [storeProfile, setStoreProfile] = useState<StoreProfileDraft>({
    store_name: storeContext.store_name,
    fictional_npwp: storeContext.fictional_npwp,
    owner_name: storeContext.owner_name,
    address: storeContext.address,
  });
  const [skuPriceInputs, setSkuPriceInputs] = useState<Record<string, string>>(
    {}
  );
  const [reviewerNote, setReviewerNote] = useState("");
  const [submittingDecision, setSubmittingDecision] =
    useState<ResolvableDecision | null>(null);
  const [errorState, setErrorState] = useState<ActionableErrorState | null>(
    null
  );
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Cache Idempotency-Key per action attempt so rapid double-clicks reuse the exact same key.
  const idempotencyRef = useRef<{ signature: string; key: string } | null>(null);
  // Track which gate approval is currently open so router.refresh() does not clear feedback banners.
  const openedApprovalIdRef = useRef<string | null>(null);
  const drawerPanelRef = useRef<HTMLElement>(null);
  const closeDrawerButtonRef = useRef<HTMLButtonElement>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);

  const skuCostMetaByCode = useMemo(() => {
    const map = new Map<
      string,
      {
        avg_admin_bps: number;
        avg_unit_shipping_idr: number;
        target_margin_bps: number;
      }
    >();
    for (const f of findings) {
      if (f.finding_type !== "MARGIN_EROSION") continue;
      const details = asObject(f.details);
      const code = String(details.sku_code ?? "").trim();
      if (!code) continue;
      map.set(code, {
        avg_admin_bps: Math.max(
          0,
          asInt(details.avg_admin_bps ?? SHOPEE_DISCOUNTED_ADMIN_BPS)
        ),
        avg_unit_shipping_idr: Math.max(0, asInt(details.avg_unit_shipping_idr)),
        target_margin_bps: Math.max(
          0,
          asInt(
            details.target_margin_bps ??
              storeContext.target_margin_bps ??
              DEFAULT_TARGET_MARGIN_BPS
          )
        ),
      });
    }
    return map;
  }, [findings, storeContext.target_margin_bps]);

  const orderedApprovals = useMemo(() => {
    const byGate = new Map<GateType, HitlApproval>();
    for (const a of localApprovals) {
      byGate.set(a.gate_type, a);
    }
    return GATE_ORDER.map((g) => byGate.get(g)).filter(
      (item): item is HitlApproval => Boolean(item)
    );
  }, [localApprovals]);

  const activeApproval = useMemo(() => {
    if (!selectedGate) return null;
    return orderedApprovals.find((a) => a.gate_type === selectedGate) ?? null;
  }, [orderedApprovals, selectedGate]);

  const activeGate3PersistedUpdates = useMemo(() => {
    if (!activeApproval || activeApproval.gate_type !== "GATE_3_SKU_PRICING") {
      return [];
    }
    return skuPriceUpdates.filter((u) => u.approval_id === activeApproval.id);
  }, [activeApproval, skuPriceUpdates]);

  // Seed editor fields when opening a gate drawer; clear feedback only when switching approvals.
  useEffect(() => {
    if (!activeApproval) {
      openedApprovalIdRef.current = null;
      return;
    }
    const isNewApproval = openedApprovalIdRef.current !== activeApproval.id;
    setNarrative(getInitialNarrative(activeApproval));
    setStoreProfile(getInitialStoreProfile(activeApproval, storeContext));
    setSkuPriceInputs(
      getInitialSkuPrices(activeApproval, activeGate3PersistedUpdates)
    );
    setReviewerNote(activeApproval.reviewer_note ?? "");
    if (isNewApproval) {
      openedApprovalIdRef.current = activeApproval.id;
      setErrorState(null);
      setSuccessMsg(null);
      idempotencyRef.current = null;
    }
  }, [activeApproval, storeContext, activeGate3PersistedUpdates]);

  // Manage drawer Escape close, Tab focus trap, and focus restoration.
  useEffect(() => {
    if (!selectedGate) return;
    lastTriggerRef.current = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => {
      closeDrawerButtonRef.current?.focus();
    }, 30);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setSelectedGate(null);
        return;
      }
      if (e.key === "Tab" && drawerPanelRef.current) {
        const focusables = drawerPanelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          eventPreventAndFocus(e, last);
        } else if (!e.shiftKey && document.activeElement === last) {
          eventPreventAndFocus(e, first);
        }
      }
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      lastTriggerRef.current?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGate]);

  const activeBaselineNarrative = activeApproval
    ? getInitialNarrative(activeApproval)
    : "";
  const activeBaselineProfile = activeApproval
    ? getInitialStoreProfile(activeApproval, storeContext)
    : null;

  const activeBaselineSkuPrices = useMemo(() => {
    if (!activeApproval || activeApproval.gate_type !== "GATE_3_SKU_PRICING") {
      return {};
    }
    return getInitialSkuPrices(activeApproval, activeGate3PersistedUpdates);
  }, [activeApproval, activeGate3PersistedUpdates]);

  const isDirty = useMemo(() => {
    if (!activeApproval || activeApproval.decision !== "ACTIVE_PENDING") {
      return false;
    }
    if (activeApproval.gate_type === "GATE_3_SKU_PRICING") {
      const codes = Object.keys(activeBaselineSkuPrices);
      return codes.some(
        (code) =>
          (skuPriceInputs[code] ?? "").trim() !== activeBaselineSkuPrices[code]
      );
    }
    if (narrative.trim() !== activeBaselineNarrative.trim()) {
      return true;
    }
    if (
      activeApproval.gate_type === "GATE_2_TAX_PMK37" &&
      activeBaselineProfile
    ) {
      return (
        storeProfile.store_name.trim() !==
          activeBaselineProfile.store_name.trim() ||
        storeProfile.fictional_npwp.trim() !==
          activeBaselineProfile.fictional_npwp.trim() ||
        storeProfile.owner_name.trim() !==
          activeBaselineProfile.owner_name.trim() ||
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
    skuPriceInputs,
    activeBaselineSkuPrices,
  ]);

  function applyLocalApprovals(next: HitlApproval[]) {
    setLocalApprovals(next);
    onOptimisticApprovalsChange?.(next);
  }

  async function handleResolve(decision: ResolvableDecision) {
    if (!canDecide || activeApproval?.decision !== "ACTIVE_PENDING" || submittingDecision) return;
    setErrorState(null);
    setSuccessMsg(null);

    let editedPayload: Record<string, unknown> | undefined;
    if (decision === "EDITED") {
      if (activeApproval.gate_type === "GATE_2_TAX_PMK37") {
        editedPayload = {
          narrative_text: narrative.trim(),
          store_profile: {
            store_name: storeProfile.store_name.trim(),
            fictional_npwp: storeProfile.fictional_npwp.trim(),
            owner_name: storeProfile.owner_name.trim(),
            address: storeProfile.address.trim(),
          },
        };
      } else if (activeApproval.gate_type === "GATE_3_SKU_PRICING") {
        const skuPrices: Record<string, number> = {};
        const payloadObj = asObject(activeApproval.proposed_payload);
        const structObj = asObject(payloadObj.structured_numbers);
        const items = Array.isArray(structObj.sku_items)
          ? (structObj.sku_items as Array<Record<string, unknown>>)
          : [];

        for (const item of items) {
          const code = String(item.sku_code ?? "").trim();
          if (!code) continue;
          const rawVal = (skuPriceInputs[code] ?? "").trim();
          const parsed = Number(rawVal);
          if (!rawVal || !Number.isSafeInteger(parsed) || parsed <= 0) {
            setErrorState({
              message: `Harga produk "${code}" harus angka bulat Rupiah lebih dari 0.`,
              fix: "Hapus titik/koma atau huruf, lalu masukkan harga bulat seperti 85000.",
            });
            return;
          }
          skuPrices[code] = parsed;
        }
        editedPayload = { sku_prices: skuPrices };
      } else {
        editedPayload = {
          narrative_text: narrative.trim(),
        };
      }
    }

    const { proposal_hash, proposal_version } = activeApproval;
    if (!proposal_hash || !proposal_version) {
      setErrorState({ message: "Draf belum lengkap.", fix: "Muat ulang halaman." });
      return;
    }
    let revision_hash: string | undefined;
    if (editedPayload) {
      if (!window.confirm("Setujui perubahan versi " + (proposal_version + 1) +
        "? Periksa kembali nilai yang Anda ubah. Keputusan ini akan dicatat dan langkah ini akan ditutup.")) return;
      const content = canonicalJson(revisionContent(proposal_hash, proposal_version, editedPayload));
      const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));
      revision_hash = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
    }
    const requestBody = {
      proposal_hash, proposal_version, revision_hash,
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

    // Apply the computed next state only after the server commits.
    const snapshot = localApprovals;
    const gateIdx = GATE_ORDER.indexOf(activeApproval.gate_type);
    const nextGateType =
      gateIdx >= 0 && gateIdx + 1 < GATE_ORDER.length
        ? GATE_ORDER[gateIdx + 1]
        : null;

    const optimisticNext = snapshot.map((item) => {
      if (item.id === activeApproval.id) {
        return {
          ...item,
          decision,
          reviewer_note: reviewerNote.trim() || item.reviewer_note,
        };
      }
      if (
        nextGateType &&
        item.gate_type === nextGateType &&
        item.decision === "QUEUED_PENDING"
      ) {
        return { ...item, decision: "ACTIVE_PENDING" as HitlDecision };
      }
      return item;
    });


    setSubmittingDecision(decision);
    setSuccessMsg("Menyimpan keputusan Anda...");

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
      if (!res.ok && res.status >= 400 && res.status < 500) {
        setSuccessMsg(null);
        setErrorState({
          message: res.status === 404 ? "Akses toko atau izin persetujuan berubah." : data?.error || "Keputusan belum disimpan.",
          fix: res.status === 400 ? "Periksa isian dan perubahan Anda." : "Muat ulang halaman dan periksa toko serta versi draf.",
        });
        return;
      }
      if (!res.ok) {
        throw new Error(data?.error || "Keputusan belum berhasil disimpan.");
      }

      const artifactLabel =
        activeApproval.gate_type === "GATE_3_SKU_PRICING" ? "CSV" : "PDF";

      const serverMerged = optimisticNext.map((item) => {
        if (item.id === activeApproval.id) {
          return {
            ...item,
            ...(data.approval && typeof data.approval === "object"
              ? data.approval
              : {}),
            generated_artifact_url:
              typeof data.download_url === "string"
                ? data.download_url
                : item.generated_artifact_url,
          };
        }
        return item;
      });
      applyLocalApprovals(serverMerged);

      if (decision === "REJECTED") {
        setSuccessMsg(
          activeApproval.gate_type === "GATE_3_SKU_PRICING"
            ? "Langkah 3 dilewati tanpa mengubah harga produk. Seluruh pengecekan selesai."
            : "Langkah dilewati. Anda bisa langsung melanjutkan langkah berikutnya."
        );
      } else if (decision === "EDITED") {
        setSuccessMsg(
          `Perubahan tersimpan dan file ${artifactLabel} siap diunduh.`
        );
      } else {
        setSuccessMsg(
          `Langkah disetujui dan file ${artifactLabel} siap diunduh.`
        );
      }

      router.refresh();
    } catch (err) {
      // Roll back optimistic state so the UI stays honest on failure.
      applyLocalApprovals(snapshot);
      setSuccessMsg(null);
      setErrorState({
        message:
          err instanceof Error
            ? err.message
            : "Koneksi terputus saat menyimpan keputusan.",
        fix: "Periksa koneksi internet Anda lalu tekan tombol Coba Simpan Lagi di bawah.",
        retryDecision: decision,
      });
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
      return `Omzet sejak awal tahun: ${formatRupiah(asInt(nums.ytd_total_revenue_idr))}`;
    }
    const savedCount = skuPriceUpdates.filter(
      (u) => u.approval_id === approval.id
    ).length;
    if (
      savedCount > 0 &&
      (approval.decision === "APPROVED" || approval.decision === "EDITED")
    ) {
      return `${savedCount} harga produk disimpan`;
    }
    return `${asInt(nums.eroded_sku_count)} produk untung tipis`;
  }

  const activePayload = activeApproval
    ? asObject(activeApproval.final_payload ?? activeApproval.proposed_payload)
    : {};
  const activeStructured = asObject(activePayload.structured_numbers);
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
  const canActOnGate = canDecide && activeApproval?.decision === "ACTIVE_PENDING";
  const simulationOnly = merchantReport && activeApproval?.gate_type === "GATE_2_TAX_PMK37";
  const fixture = simulationProfile(storeContext.store_name);
  const fixtureSelected = storeProfile.fictional_npwp === fixture.fictional_npwp &&
    storeProfile.owner_name === fixture.owner_name && storeProfile.address === fixture.address;

  return (
    <section
      aria-label="3 langkah persetujuan Anda"
      className="space-y-4"
    >
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-ink">
            {batchStatus === "COMPLETED" ? "Hasil keputusan dan dokumen" : "Tinjauan laporan"}
          </h2>
          <p className="text-xs text-muted sm:text-sm">
            {batchStatus === "COMPLETED" ? "Keputusan telah dicatat. Tidak ada dokumen yang dikirim atau harga toko yang diubah otomatis."
              : canDecide ? "Tidak ada dokumen yang dikirim otomatis. Buka tiap langkah, cek angkanya, lalu setujui atau lewati."
              : "Anda dapat membaca draf dan mengunduh dokumen yang telah disetujui."}
          </p>
        </div>
        {batchStatus === "COMPLETED" && (
          <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-charcoal px-3 py-1 text-xs font-bold text-lime sm:self-auto">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Semua langkah selesai
          </span>
        )}
      </div>

      {orderedApprovals.length === 0 ? (
        <div className="flex items-center gap-3 border-y border-border-soft py-6 text-sm text-muted">
          <Clock className="h-4 w-4 shrink-0 text-charcoal" aria-hidden="true" />
          <span>
            Daftar 3 langkah akan muncul otomatis begitu laporan selesai dihitung.
          </span>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {orderedApprovals.map((approval) => {
            const meta = GATE_META[approval.gate_type];
            const badge = decisionBadge(approval.decision);
            const Icon = meta.Icon;
            const BadgeIcon = badge.Icon;
            const showDownload =
              (approval.decision === "APPROVED" ||
                approval.decision === "EDITED") &&
              Boolean(approval.generated_artifact_url);

            return (
              <div
                key={approval.id}
                className={`flex flex-col justify-between gap-4 rounded-2xl border p-5 transition-colors ${badge.cardClass}`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-charcoal font-mono text-xs font-bold text-lime">
                        {meta.step}
                      </span>
                      <div>
                        <div className="text-sm font-bold leading-tight text-ink">
                          {meta.label}
                        </div>
                        <div className="text-[11px] text-muted">
                          {meta.regulation}
                        </div>
                      </div>
                    </div>
                    <Icon
                      className="h-4 w-4 shrink-0 text-muted"
                      aria-hidden="true"
                    />
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.className}`}
                  >
                    <BadgeIcon className="h-3 w-3" aria-hidden="true" />
                    {badge.label}
                  </span>

                  <p className="border-t border-border-soft pt-2.5 font-mono text-xs font-semibold text-ink tabular-nums">
                    {renderCardSummary(approval)}
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedGate(approval.gate_type)}
                    className={`min-h-[44px] w-full rounded-full px-4 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal focus-visible:ring-offset-2 ${
                      approval.decision === "ACTIVE_PENDING"
                        ? "bg-lime text-ink hover:bg-lime-hover"
                        : "border border-charcoal/20 bg-cream-soft text-ink hover:bg-border-soft/60"
                    }`}
                  >
                    {canDecide && approval.decision === "ACTIVE_PENDING"
                      ? "Tinjau & Setujui"
                      : approval.decision === "QUEUED_PENDING"
                        ? "Lihat Draf"
                        : "Lihat Rincian"}
                  </button>

                  {showDownload && approval.generated_artifact_url && (
                    <a
                      href={approval.generated_artifact_url}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-charcoal px-3 text-xs font-bold text-lime transition-colors hover:bg-charcoal-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      {meta.downloadLabel}
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <AnimatePresence>
        {activeApproval && (
          <div
            key="hitl-drawer-root"
            className="fixed inset-0 z-50 flex justify-end"
            role="dialog"
            aria-modal="true"
            aria-label={`Tinjau ${GATE_META[activeApproval.gate_type].label}`}
          >
            <m.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              className="fixed inset-0 bg-charcoal/50 backdrop-blur-[2px]"
              onClick={() => setSelectedGate(null)}
            />

            <m.aside
              ref={drawerPanelRef}
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
              className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-border-soft bg-cream shadow-2xl"
            >
              <div className="flex shrink-0 items-start justify-between gap-4 bg-charcoal px-5 py-4 text-white sm:px-6">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex rounded-full bg-lime px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-ink uppercase">
                      {GATE_META[activeApproval.gate_type].shortLabel}
                    </span>
                    <span className="text-[11px] font-medium text-zinc-300">
                      {decisionText(activeApproval.decision)}
                    </span>
                  </div>
                  <h3 className="text-lg font-extrabold tracking-tight">
                    {GATE_META[activeApproval.gate_type].label}
                  </h3>
                </div>
                <button
                  ref={closeDrawerButtonRef}
                  type="button"
                  aria-label="Tutup panel tinjauan"
                  onClick={() => setSelectedGate(null)}
                  className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
                <div className="space-y-1 text-sm">
                  <strong>Draf versi {activeApproval.proposal_version} · {String(activePayload.rule_version ?? "Versi lama")}</strong>
                  <p>{activeApproval.gate_type === "GATE_3_SKU_PRICING"
                    ? "Persetujuan menyimpan harga dalam laporan ini dan membuka CSV. Harga di toko tidak berubah otomatis."
                    : activeApproval.gate_type === "GATE_2_TAX_PMK37"
                      ? "Persetujuan membuka PDF simulasi pajak. Perubahan identitas disimpan untuk laporan ini. Tidak ada pelaporan otomatis."
                      : "Persetujuan membuka PDF rincian klaim. Periksa ketentuan diskon, retur dan ongkir sebelum mengirimnya sendiri."}</p>
                  {canActOnGate && activeApproval.gate_type === "GATE_2_TAX_PMK37" && storeContext.owner_name === "Belum diisi" && (
                    <p role="note">Profil pajak belum lengkap. Dokumen ini hanya simulasi. Jangan masukkan identitas asli. Pilih Lewati jika data belum siap.</p>
                  )}
                  <p>Menolak melewati tindakan ini. Keputusan dicatat dan tidak dapat diubah.</p>
                  {asObject(activePayload.verifier_status).fallback_used === true && <p>Mode cadangan · Draf dibuat dari perhitungan lokal.</p>}
                </div>
                <AnimatePresence initial={false}>
                  {errorState && (
                    <m.div
                      key="drawer-error"
                      role="alert"
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                      className="space-y-2 rounded-2xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger"
                    >
                      <div className="flex items-start gap-2">
                        <AlertCircle
                          className="mt-0.5 h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                        <div className="space-y-1">
                          <p className="font-bold">{errorState.message}</p>
                          <p>Cara memperbaiki: {errorState.fix}</p>
                        </div>
                      </div>
                      {canActOnGate && errorState.retryDecision && (
                        <button
                          type="button"
                          onClick={() =>
                            handleResolve(errorState.retryDecision!)
                          }
                          className="inline-flex min-h-[44px] items-center rounded-full bg-danger px-4 text-xs font-bold text-white"
                        >
                          Coba Simpan Lagi
                        </button>
                      )}
                    </m.div>
                  )}
                  {successMsg && (
                    <m.div
                      key="drawer-success"
                      role="status"
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                      className="flex items-center gap-2 rounded-2xl bg-charcoal px-4 py-3 text-xs font-semibold text-lime"
                    >
                      <CheckCircle2
                        className="h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{successMsg}</span>
                    </m.div>
                  )}
                </AnimatePresence>

                {activeApproval.gate_type === "GATE_1_DISPUTE" && (
                  <>
                    <div className="space-y-3 border-b border-border-soft pb-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold tracking-wide text-charcoal uppercase">
                          Ringkasan angka (terkunci)
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink">
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          Selisih Rp0
                        </span>
                      </div>
                      <dl className="grid grid-cols-2 gap-3 font-mono text-xs tabular-nums">
                        <div>
                          <dt className="font-sans text-[11px] text-muted">
                            Total klaim
                          </dt>
                          <dd className="text-base font-extrabold text-ink">
                            {formatRupiah(
                              asInt(activeStructured.total_leakage_idr)
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-sans text-[11px] text-muted">
                            Total omzet ({asInt(activeStructured.total_orders)}{" "}
                            pesanan)
                          </dt>
                          <dd className="text-sm font-semibold text-charcoal">
                            {formatRupiah(
                              asInt(activeStructured.gross_revenue_idr)
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-sans text-[11px] text-muted">
                            Potongan admin berlebih
                          </dt>
                          <dd className="text-ink">
                            {formatRupiah(
                              asInt(activeStructured.admin_discount_leakage_idr)
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-sans text-[11px] text-muted">
                            Retur COD / Ongkir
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
                          Isi surat klaim
                        </label>
                        {isDirty && (
                          <span className="text-[11px] font-semibold text-charcoal">
                            Belum disimpan
                          </span>
                        )}
                      </div>
                      <textarea
                        id="gate1-narrative"
                        rows={8}
                        value={narrative}
                        onChange={(e) => setNarrative(e.target.value)}
                        readOnly={jury || !canActOnGate}
                        className={`w-full rounded-2xl border p-3.5 text-sm leading-relaxed text-ink focus:outline-none focus:ring-2 focus:ring-charcoal ${
                          canActOnGate
                            ? "border-charcoal/45 bg-white"
                            : "border-border-soft bg-cream-soft/70 text-charcoal"
                        }`}
                      />
                    </div>
                  </>
                )}

                {activeApproval.gate_type === "GATE_2_TAX_PMK37" && (
                  <>
                    <div className="space-y-3 border-b border-border-soft pb-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold tracking-wide text-charcoal uppercase">
                          Hitungan batas pajak Rp500 juta
                        </span>
                        <Lock className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                      </div>
                      <dl className="grid grid-cols-2 gap-3 font-mono text-xs tabular-nums">
                        <div>
                          <dt className="font-sans text-[11px] text-muted">
                            Omzet setahun
                          </dt>
                          <dd className="text-base font-extrabold text-ink">
                            {formatRupiah(
                              asInt(activeStructured.ytd_total_revenue_idr)
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-sans text-[11px] text-muted">
                            Perkiraan PPh 22 (0,5%)
                          </dt>
                          <dd className="text-sm font-bold text-ink">
                            {formatRupiah(
                              asInt(activeStructured.estimated_pph22_idr)
                            )}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="space-y-3 border-b border-border-soft pb-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-ink">
                          Identitas toko pada surat
                        </span>
                        {isDirty && (
                          <span className="text-[11px] font-semibold text-charcoal">
                            Belum disimpan
                          </span>
                        )}
                      </div>
                      {simulationOnly ? (
                        <div className="space-y-3 rounded-xl bg-cream p-4 text-sm text-ink">
                          <p>PDF simulasi saja. Jangan masukkan identitas asli. Profil contoh hanya berlaku untuk laporan ini, tanpa pelaporan otomatis.</p>
                          <p>{fixture.store_name} · {fixture.owner_name} · {fixture.address} · NPWP fiktif {fixture.fictional_npwp}</p>
                          {canActOnGate && <label className="flex items-start gap-2">
                            <input type="checkbox" checked={fixtureSelected} disabled={Boolean(submittingDecision)}
                              onChange={event => setStoreProfile(event.target.checked ? fixture : getInitialStoreProfile(activeApproval, storeContext))} />
                            Gunakan profil contoh lalu pilih Simpan Perubahan, atau pilih Lewati tanpa membuat PDF.
                          </label>}
                        </div>
                      ) : (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                            readOnly={jury || !canActOnGate}
                            className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-white px-3 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
                          />
                        </div>
                        <div className="space-y-1">
                          <label
                            htmlFor="gate2-npwp"
                            className="text-[11px] font-semibold text-muted"
                          >
                            Nomor NPWP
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
                            readOnly={jury || !canActOnGate}
                            className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-white px-3 font-mono text-xs text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
                          />
                        </div>
                        <div className="space-y-1 sm:col-span-2">
                          <label
                            htmlFor="gate2-owner"
                            className="text-[11px] font-semibold text-muted"
                          >
                            Nama Pemilik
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
                            readOnly={jury || !canActOnGate}
                            className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-white px-3 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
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
                            readOnly={jury || !canActOnGate}
                            className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-white px-3 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
                          />
                        </div>
                      </div>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="gate2-narrative"
                        className="text-xs font-bold text-ink"
                      >
                        Isi surat pernyataan pajak
                      </label>
                      <textarea
                        id="gate2-narrative"
                        rows={6}
                        value={narrative}
                        onChange={(e) => setNarrative(e.target.value)}
                        readOnly={jury || !canActOnGate}
                        className={`w-full rounded-2xl border p-3.5 text-sm leading-relaxed text-ink focus:outline-none focus:ring-2 focus:ring-charcoal ${
                          canActOnGate
                            ? "border-charcoal/45 bg-white"
                            : "border-border-soft bg-cream-soft/70 text-charcoal"
                        }`}
                      />
                    </div>
                  </>
                )}

                {activeApproval.gate_type === "GATE_3_SKU_PRICING" && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink">
                        Atur harga jual baru
                      </span>
                      <span className="font-mono text-xs text-muted">
                        Target untung:{" "}
                        {formatBpsPercent(
                          storeContext.target_margin_bps ??
                            DEFAULT_TARGET_MARGIN_BPS
                        )}
                      </span>
                    </div>

                    {activeSkuItems.length === 0 ? (
                      <div className="border-y border-border-soft py-6 text-center text-xs text-muted">
                        Semua produk sudah memenuhi target untung. Klik Setujui
                        untuk menyelesaikan pengecekan.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {activeSkuItems.map((item, idx) => {
                          const skuCode = String(item.sku_code ?? "");
                          const currentPriceIdr = asInt(item.current_price_idr);
                          const cogsIdr = asInt(item.cogs_idr);
                          const currentMarginBps = asInt(
                            item.current_margin_bps
                          );
                          const recommendedPriceIdr = asInt(
                            item.recommended_price_idr
                          );

                          const persisted = activeGate3PersistedUpdates.find(
                            (u) => u.sku_code === skuCode
                          );
                          const meta = skuCostMetaByCode.get(skuCode);
                          const avgAdminBps =
                            meta?.avg_admin_bps ?? SHOPEE_DISCOUNTED_ADMIN_BPS;
                          const avgUnitShippingIdr =
                            meta?.avg_unit_shipping_idr ?? 0;
                          const targetMarginBps =
                            meta?.target_margin_bps ??
                            storeContext.target_margin_bps ??
                            DEFAULT_TARGET_MARGIN_BPS;

                          const rawInput =
                            skuPriceInputs[skuCode] ??
                            String(
                              persisted?.approved_price_idr ??
                                recommendedPriceIdr
                            );
                          const parsedPrice = Number(rawInput);
                          const isValidPrice =
                            rawInput.trim() !== "" &&
                            Number.isSafeInteger(parsedPrice) &&
                            parsedPrice > 0;

                          const effectivePrice = persisted
                            ? persisted.approved_price_idr
                            : isValidPrice
                              ? parsedPrice
                              : recommendedPriceIdr;

                          const liveProjectedMarginBps = persisted
                            ? persisted.projected_margin_bps
                            : isValidPrice
                              ? computeProjectedMarginBps(
                                  parsedPrice,
                                  cogsIdr,
                                  avgAdminBps,
                                  avgUnitShippingIdr
                                )
                              : asInt(item.projected_margin_bps);

                          const deltaIdr = effectivePrice - currentPriceIdr;

                          return (
                            <div
                              key={`${skuCode}-${idx}`}
                              className="space-y-3 rounded-2xl border border-charcoal/45 bg-white p-4"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <div className="font-mono text-sm font-bold text-ink">
                                    {skuCode}
                                  </div>
                                  <div className="font-mono text-[11px] text-muted tabular-nums">
                                    Admin {formatBpsPercent(avgAdminBps)} ·
                                    Ongkir {formatRupiah(avgUnitShippingIdr)}
                                  </div>
                                </div>
                                <span
                                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                                    liveProjectedMarginBps >= targetMarginBps
                                      ? "bg-charcoal text-lime"
                                      : "bg-danger-soft text-danger border border-danger/30"
                                  }`}
                                >
                                  Untung:{" "}
                                  {formatBpsPercent(liveProjectedMarginBps)}
                                </span>
                              </div>

                              <dl className="grid grid-cols-2 gap-2 font-mono text-[11px] tabular-nums sm:grid-cols-4">
                                <div>
                                  <dt className="font-sans text-muted">
                                    Harga kini
                                  </dt>
                                  <dd className="font-semibold text-ink">
                                    {formatRupiah(currentPriceIdr)}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="font-sans text-muted">
                                    Modal
                                  </dt>
                                  <dd className="font-semibold text-ink">
                                    {formatRupiah(cogsIdr)}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="font-sans text-muted">
                                    Untung awal
                                  </dt>
                                  <dd className="font-bold text-danger">
                                    {formatBpsPercent(currentMarginBps)}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="font-sans text-muted">
                                    Saran
                                  </dt>
                                  <dd className="font-bold text-charcoal">
                                    {formatRupiah(recommendedPriceIdr)}
                                  </dd>
                                </div>
                              </dl>

                              <div className="flex flex-col justify-between gap-2 pt-1 sm:flex-row sm:items-end">
                                <div className="flex-1 space-y-1">
                                  <label
                                    htmlFor={`sku-price-${idx}`}
                                    className="block text-[11px] font-semibold text-muted"
                                  >
                                    Harga baru yang dipilih (Rp)
                                  </label>
                                  <input
                                    id={`sku-price-${idx}`}
                                    type="number"
                                    min={1}
                                    step={500}
                                    value={rawInput}
                                    readOnly={jury || !canActOnGate}
                                    onChange={(e) =>
                                      setSkuPriceInputs((prev) => ({
                                        ...prev,
                                        [skuCode]: e.target.value,
                                      }))
                                    }
                                    className={`min-h-[44px] w-full rounded-xl border px-3 font-mono text-sm font-bold text-ink tabular-nums focus:outline-none focus:ring-2 focus:ring-charcoal ${
                                      canActOnGate
                                        ? isValidPrice
                                          ? "border-charcoal/45 bg-white"
                                          : "border-danger bg-danger-soft"
                                        : "border-border-soft bg-cream-soft text-charcoal"
                                    }`}
                                  />
                                </div>
                                <div className="flex min-h-[44px] shrink-0 flex-col justify-center rounded-xl bg-cream-soft px-3 py-2 text-right font-mono text-xs tabular-nums">
                                  <span className="font-sans text-[10px] text-muted">
                                    Selisih harga
                                  </span>
                                  <span
                                    className={`font-bold ${
                                      deltaIdr >= 0
                                        ? "text-ink"
                                        : "text-danger"
                                    }`}
                                  >
                                    {deltaIdr >= 0 ? "+" : ""}
                                    {formatRupiah(deltaIdr)}
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {jury ? <p>Demo sintetis • Setujui atau tolak tanpa mengubah data.</p> : <div className="space-y-1.5">
                  <label
                    htmlFor="hitl-reviewer-note"
                    className="text-xs font-bold text-ink"
                  >
                    Catatan Anda (opsional)
                  </label>
                  <textarea
                    id="hitl-reviewer-note"
                    rows={2}
                    maxLength={1000}
                    value={reviewerNote}
                    onChange={(e) => setReviewerNote(e.target.value)}
                    readOnly={jury || !canActOnGate}
                    placeholder="Contoh: Sudah dicek dengan resi dan faktur toko."
                    className="w-full rounded-2xl border border-charcoal/45 bg-white p-3 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
                  />
                </div>}

                {activeApproval.decision === "EDITED" &&
                  activeDiffEntries.length > 0 && (
                    <div className="space-y-2 border-t border-border-soft pt-4">
                      <div className="text-xs font-bold text-ink">
                        Perubahan yang Anda simpan
                      </div>
                      <ul className="space-y-2 font-mono text-[11px]">
                        {activeDiffEntries.map(([field, delta]) => {
                          const pair = asObject(delta);
                          return (
                            <li
                              key={field}
                              className="space-y-1 rounded-xl border border-charcoal/45 bg-white p-2.5"
                            >
                              <div className="font-bold text-ink">{field}</div>
                              <div className="break-words text-danger line-through">
                                {String(pair.before ?? "-")}
                              </div>
                              <div className="break-words font-semibold text-ink">
                                {String(pair.after ?? "-")}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
              </div>

              <div className="shrink-0 space-y-2.5 border-t border-charcoal/45 bg-white px-5 py-4 sm:px-6">
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-charcoal">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Simulasi IDR
                  </span>
                  <span className="text-muted">Periksa bukti dan syarat</span>
                </div>

                {canActOnGate && (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      disabled={Boolean(submittingDecision) || simulationOnly}
                      onClick={() => handleResolve("APPROVED")}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full bg-charcoal px-4 py-2 text-xs font-bold text-lime hover:bg-charcoal-deep disabled:opacity-60"
                    >
                      {submittingDecision === "APPROVED" ? (
                        <Loader2
                          className="h-4 w-4 motion-safe:animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      )}
                      Setujui
                    </button>
                    {!jury && <button
                      type="button"
                      disabled={Boolean(submittingDecision) || (simulationOnly && !fixtureSelected)}
                      onClick={() => handleResolve("EDITED")}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full bg-lime px-4 py-2 text-xs font-bold text-ink hover:bg-lime-hover disabled:opacity-60"
                    >
                      {submittingDecision === "EDITED" ? (
                        <Loader2
                          className="h-4 w-4 motion-safe:animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <Edit3 className="h-4 w-4" aria-hidden="true" />
                      )}
                      Simpan Perubahan
                    </button>}
                    <button
                      type="button"
                      disabled={Boolean(submittingDecision)}
                      onClick={() => handleResolve("REJECTED")}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-danger/30 bg-white px-4 py-2 text-xs font-bold text-danger hover:bg-danger-soft disabled:opacity-60"
                    >
                      {submittingDecision === "REJECTED" ? (
                        <Loader2
                          className="h-4 w-4 motion-safe:animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                      )}
                      Lewati
                    </button>
                  </div>
                )}

                {activeDownloadUrl && (
                  <a
                    href={activeDownloadUrl}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-lime px-4 py-2.5 text-sm font-bold text-ink transition-colors hover:bg-lime-hover"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    {GATE_META[activeApproval.gate_type].downloadLabel}
                  </a>
                )}

                {!canActOnGate && !activeDownloadUrl && (
                  <div className="py-1 text-center text-xs text-muted">
                    {activeApproval.decision === "REJECTED"
                      ? "Langkah ini dilewati sehingga dokumen tidak dibuat."
                      : activeApproval.decision === "QUEUED_PENDING"
                        ? "Selesaikan langkah sebelumnya terlebih dahulu."
                        : "Hanya lihat."}
                  </div>
                )}
              </div>
            </m.aside>
          </div>
        )}
      </AnimatePresence>
    </section>
  );
}
