"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, m } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { EASE_OUT_EXPO } from "@/components/landing/LandingMotionProvider";
import {
  CUSTOM_DEMO_SCENARIOS,
  SUPPORTED_CITIES,
  SUPPORTED_COURIERS,
  cloneScenario,
  createTestCaseRow,
  ensureDemoTrackingNumber,
  previewCustomDemoAudit,
  serializeCustomDemoToCsv,
  type CustomDemoRow,
  type DemoScenarioId,
  type HeaderMode,
  type RowBadge,
  type TestCaseKind,
} from "@/lib/demo/custom-builder";
import { generateSyntheticScaleEvidenceDataUrl } from "@/lib/demo/evidence-canvas";
import {
  DEFAULT_STORE_CONTEXT,
  formatRupiah,
  type StoreContext,
  type TransactionMarketplace,
} from "@/lib/domain/types";

const MAX_EVIDENCE_IMAGES = 3;
const PMK37_THRESHOLD_IDR = 500_000_000;

const PRESET_EVIDENCE_SIGNATURE: Record<
  string,
  { tracking_number: string; actual_weight_gram: number }
> = {
  "/demo/evidence-1.png": {
    tracking_number: "SG-JNE-2026-001",
    actual_weight_gram: 1200,
  },
  "/demo/evidence-2.png": {
    tracking_number: "SG-JNT-2026-002",
    actual_weight_gram: 1000,
  },
  "/demo/evidence-3.png": {
    tracking_number: "SG-SCP-2026-003",
    actual_weight_gram: 850,
  },
};

const QUICK_YTD_PRESETS = [
  { label: "Aman (Rp250 jt)", value: 250_000_000 },
  { label: "Hampir Batas (Rp465 jt)", value: 465_000_000 },
  { label: "Lewat Batas (Rp495 jt)", value: 495_000_000 },
] as const;

interface ActionableError {
  message: string;
  fix: string;
}

interface CustomDemoBuilderProps {
  onLaunchStandard25: () => void;
  standardLaunching: boolean;
}

function getRowBadgeStyle(kind: RowBadge["kind"]): string {
  switch (kind) {
    case "admin":
    case "cod":
    case "shipping":
      return "border-danger/35 bg-danger-soft text-danger";
    case "margin":
      return "border-charcoal/30 bg-cream-soft text-charcoal";
    case "healthy":
    default:
      return "border-border-soft bg-white text-muted";
  }
}

function parseNonNegativeInt(raw: string): number {
  const digits = raw.replace(/[^0-9]/g, "");
  if (!digits) return 0;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function parseOptionalInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/[^0-9]/g, "");
  if (!digits) return null;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export default function CustomDemoBuilder({
  onLaunchStandard25,
  standardLaunching,
}: CustomDemoBuilderProps) {
  const router = useRouter();
  const initialScenario = useMemo(() => cloneScenario("lengkap"), []);

  const [scenarioId, setScenarioId] = useState<DemoScenarioId>("lengkap");
  const [headerMode, setHeaderMode] = useState<HeaderMode>(
    initialScenario.header_mode
  );
  const [storeContext, setStoreContext] = useState<StoreContext>(
    initialScenario.store_context
  );
  const [rows, setRows] = useState<CustomDemoRow[]>(initialScenario.rows);
  const [expandedLogistics, setExpandedLogistics] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ActionableError | null>(null);

  const preview = useMemo(
    () => previewCustomDemoAudit(rows, storeContext),
    [rows, storeContext]
  );

  const evidenceCount = useMemo(
    () => rows.filter((r) => r.include_shipping_evidence).length,
    [rows]
  );

  const ytdProgressPct = Math.min(
    100,
    Math.round((preview.summary.ytd_total_revenue_idr / PMK37_THRESHOLD_IDR) * 100)
  );

  const taxStatusLabel =
    preview.summary.tax_status === "EXCEEDED_THRESHOLD"
      ? "Melewati Batas"
      : preview.summary.tax_status === "APPROACHING_THRESHOLD"
        ? "Mendekati Batas"
        : "Aman";

  function applyScenario(id: DemoScenarioId) {
    const next = cloneScenario(id);
    setScenarioId(id);
    setHeaderMode(next.header_mode);
    setStoreContext(next.store_context);
    setRows(next.rows);
    setExpandedLogistics({});
    setError(null);
  }

  function updateRow(id: string, patch: Partial<CustomDemoRow>) {
    setRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...patch } : row))
    );
  }

  function handleToggleEvidence(row: CustomDemoRow, nextValue: boolean) {
    setError(null);
    if (nextValue && !row.include_shipping_evidence && evidenceCount >= MAX_EVIDENCE_IMAGES) {
      setError({
        message: `Maksimal ${MAX_EVIDENCE_IMAGES} pesanan dengan bukti timbangan per pengecekan.`,
        fix: "Matikan centang bukti timbangan pada salah satu pesanan lain sebelum menambah bukti baru.",
      });
      return;
    }
    updateRow(row.id, {
      include_shipping_evidence: nextValue,
      tracking_number: nextValue
        ? ensureDemoTrackingNumber(row)
        : row.tracking_number,
      actual_weight_gram:
        nextValue && (!row.actual_weight_gram || row.actual_weight_gram <= 0)
          ? 900
          : row.actual_weight_gram,
      billed_weight_gram:
        nextValue && (!row.billed_weight_gram || row.billed_weight_gram <= 0)
          ? 2500
          : row.billed_weight_gram,
    });
    if (nextValue) {
      setExpandedLogistics((prev) => ({ ...prev, [row.id]: true }));
    }
  }

  function handleAddCase(kind: TestCaseKind) {
    setError(null);
    if (rows.length >= 200) {
      setError({
        message: "Maksimal 200 pesanan per simulasi.",
        fix: "Hapus beberapa baris pesanan yang tidak diperlukan sebelum menambah baris baru.",
      });
      return;
    }
    if (kind === "shipping_mismatch" && evidenceCount >= MAX_EVIDENCE_IMAGES) {
      setError({
        message: `Maksimal ${MAX_EVIDENCE_IMAGES} pesanan dengan bukti timbangan.`,
        fix: "Hapus atau matikan bukti timbangan pada pesanan lain terlebih dahulu.",
      });
      return;
    }
    const newRow = createTestCaseRow(kind, rows.length);
    setRows((prev) => [...prev, newRow]);
    if (kind === "shipping_mismatch") {
      setExpandedLogistics((prev) => ({ ...prev, [newRow.id]: true }));
    }
  }

  function handleRemoveRow(id: string) {
    setRows((prev) => prev.filter((row) => row.id !== id));
    setExpandedLogistics((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  function handleDownloadCsv() {
    if (rows.length === 0) {
      setError({
        message: "Belum ada baris pesanan untuk diunduh.",
        fix: "Tambahkan minimal 1 pesanan atau pilih salah satu skenario di atas.",
      });
      return;
    }
    const csv = serializeCustomDemoToCsv(rows, headerMode);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download =
      headerMode === "schema_drift"
        ? `settleguard-${scenarioId}-kolom-berbeda.csv`
        : `settleguard-${scenarioId}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function handleRunCustomAudit() {
    setError(null);
    if (rows.length === 0) {
      setError({
        message: "Daftar pesanan masih kosong.",
        fix: "Tambahkan minimal 1 pesanan atau pilih salah satu skenario simulasi di atas.",
      });
      return;
    }

    const missingWeightRow = rows.find(
      (r) =>
        r.include_shipping_evidence &&
        !r.is_cod_return &&
        (!r.actual_weight_gram || r.actual_weight_gram <= 0)
    );
    if (missingWeightRow) {
      const label = missingWeightRow.order_id.trim() || missingWeightRow.id;
      setExpandedLogistics((prev) => ({
        ...prev,
        [missingWeightRow.id]: true,
      }));
      setError({
        message: `Berat asli timbangan pada pesanan ${label} belum diisi.`,
        fix: "Isi kolom Berat Asli (gram) dengan angka lebih dari 0, atau matikan centang bukti timbangan pada pesanan tersebut.",
      });
      return;
    }

    setSubmitting(true);
    try {
      const sanitizedStoreContext: StoreContext = {
        ...storeContext,
        store_name:
          storeContext.store_name.trim() || DEFAULT_STORE_CONTEXT.store_name,
        owner_name:
          storeContext.owner_name.trim() || DEFAULT_STORE_CONTEXT.owner_name,
        fictional_npwp:
          storeContext.fictional_npwp.trim() ||
          DEFAULT_STORE_CONTEXT.fictional_npwp,
      };

      const payloadRows = rows.map((r) => {
        let evidenceImageUrl: string | null = null;
        let actualWeightGram: number | null = null;
        let trackingNumber: string | null = r.tracking_number.trim() || null;

        if (r.include_shipping_evidence && !r.is_cod_return) {
          const safeWeight = Math.trunc(r.actual_weight_gram as number);
          const resolvedTracking = ensureDemoTrackingNumber(r);
          actualWeightGram = safeWeight;
          trackingNumber = resolvedTracking;

          const presetSig = r.preset_evidence_url
            ? PRESET_EVIDENCE_SIGNATURE[r.preset_evidence_url]
            : undefined;
          const matchesPreset =
            presetSig &&
            presetSig.actual_weight_gram === safeWeight &&
            presetSig.tracking_number.toUpperCase() ===
              resolvedTracking.toUpperCase();

          if (matchesPreset && r.preset_evidence_url) {
            evidenceImageUrl = r.preset_evidence_url;
          } else {
            evidenceImageUrl = generateSyntheticScaleEvidenceDataUrl({
              tracking_number: resolvedTracking,
              courier: r.courier || "JNE",
              origin_city: r.origin_city || "Bogor",
              destination_city: r.destination_city || "Jakarta Selatan",
              actual_weight_gram: safeWeight,
              billed_weight_gram: r.billed_weight_gram,
            });
          }
        }

        return {
          marketplace: r.marketplace,
          order_id: r.order_id.trim() || `ORD-${r.id}`,
          sku_code: r.sku_code.trim() || "SKU-UJI",
          tx_date: r.tx_date || "2026-11-18",
          quantity: Math.max(1, Math.trunc(r.quantity)),
          gross_amount_idr: Math.max(0, Math.trunc(r.gross_amount_idr)),
          cogs_idr:
            typeof r.cogs_idr === "number" && r.cogs_idr > 0
              ? Math.trunc(r.cogs_idr)
              : null,
          admin_fee_idr: Math.max(0, Math.trunc(r.admin_fee_idr)),
          shipping_charged_idr: Math.max(0, Math.trunc(r.shipping_charged_idr)),
          is_cod_return: Boolean(r.is_cod_return),
          tracking_number: trackingNumber,
          courier: r.courier.trim() || null,
          origin_city: r.origin_city.trim() || null,
          destination_city: r.destination_city.trim() || null,
          billed_weight_gram:
            typeof r.billed_weight_gram === "number"
              ? Math.max(0, Math.trunc(r.billed_weight_gram))
              : null,
          evidence_image_url: evidenceImageUrl,
          actual_weight_gram: actualWeightGram,
        };
      });

      const res = await fetch("/api/v1/audits/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          use_demo: true,
          preset: "custom_demo",
          header_mode: headerMode,
          store_context: sanitizedStoreContext,
          rows: payloadRows,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError({
          message: data?.error ?? "Simulasi belum berhasil diproses.",
          fix: "Periksa angka yang Anda ubah (mis. nomor pesanan tidak boleh kosong), lalu tekan tombol Jalankan Pengecekan lagi.",
        });
        setSubmitting(false);
        return;
      }

      router.push(`/workspace/${encodeURIComponent(data.thread_id)}`);
    } catch {
      setError({
        message: "Koneksi internet terputus saat mengirim data simulasi.",
        fix: "Pastikan perangkat terhubung ke internet lalu tekan tombol Jalankan Pengecekan kembali.",
      });
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-8">
      {error && (
        <m.div
          role="alert"
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
          className="flex items-start gap-3 rounded-2xl border border-danger/30 bg-danger-soft px-5 py-4 text-sm text-danger"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-bold">{error.message}</p>
            <p className="text-xs leading-relaxed">
              Cara memperbaiki: {error.fix}
            </p>
          </div>
        </m.div>
      )}

      {/* 1. Scenario Selector */}
      <section aria-labelledby="scenario-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="scenario-heading" className="text-lg font-bold text-ink">
              1. Pilih skenario awal, lalu bebas ubah angkanya
            </h2>
            <p className="text-xs text-muted">
              100% data simulasi. Setiap angka yang Anda ubah langsung dihitung ulang di bawah.
            </p>
          </div>
          <button
            type="button"
            disabled={standardLaunching || submitting}
            onClick={onLaunchStandard25}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-charcoal/25 bg-white px-4 text-xs font-semibold text-charcoal transition-colors hover:bg-cream-soft disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
          >
            {standardLaunching ? (
              <>
                <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" aria-hidden="true" />
                <span>Membuka 25 pesanan...</span>
              </>
            ) : (
              <>
                <span>Langsung jalankan 25 pesanan standar</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {CUSTOM_DEMO_SCENARIOS.map((sc) => {
            const active = sc.id === scenarioId;
            return (
              <button
                key={sc.id}
                type="button"
                aria-pressed={active}
                onClick={() => applyScenario(sc.id)}
                className={`flex min-h-[112px] flex-col justify-between rounded-2xl border p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal ${
                  active
                    ? "border-charcoal bg-charcoal text-white"
                    : "border-border-soft bg-white text-ink hover:bg-cream-soft"
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold">{sc.title}</span>
                    {active && (
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-lime text-ink">
                        <Check className="h-3 w-3" aria-hidden="true" />
                      </span>
                    )}
                  </div>
                  <p
                    className={`font-mono text-[11px] font-semibold ${
                      active ? "text-lime" : "text-charcoal"
                    }`}
                  >
                    {sc.badge}
                  </p>
                </div>
                <p
                  className={`mt-2 line-clamp-2 text-[11px] leading-relaxed ${
                    active ? "text-zinc-300" : "text-muted"
                  }`}
                >
                  {sc.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Store Profile & Quick Test Controls */}
      <section
        aria-labelledby="store-settings-heading"
        className="space-y-5 rounded-3xl border border-border-soft bg-white p-5 sm:p-6"
      >
        <div className="space-y-1">
          <h2 id="store-settings-heading" className="text-base font-bold text-ink">
            2. Atur profil toko, batas pajak &amp; format kolom
          </h2>
          <p className="text-xs text-muted">
            Ubah omzet sebelumnya atau target untung untuk menguji apakah status pajak dan harga jual berubah tepat.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          <label className="block space-y-1.5 lg:col-span-2">
            <span className="text-xs font-semibold text-charcoal">Nama Toko</span>
            <input
              type="text"
              value={storeContext.store_name}
              onChange={(e) =>
                setStoreContext((prev) => ({
                  ...prev,
                  store_name: e.target.value,
                }))
              }
              className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-cream/40 px-3.5 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-charcoal">
              Target Untung Min. (%)
            </span>
            <input
              type="number"
              min={0}
              max={95}
              step={0.5}
              value={storeContext.target_margin_bps / 100}
              onChange={(e) =>
                setStoreContext((prev) => ({
                  ...prev,
                  target_margin_bps: Math.min(
                    9500,
                    Math.max(0, Math.round((Number(e.target.value) || 0) * 100))
                  ),
                }))
              }
              className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-cream/40 px-3.5 py-2 font-mono text-sm text-ink tabular-nums focus:outline-none focus:ring-2 focus:ring-charcoal"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-charcoal">
              Perkiraan Modal (%)
            </span>
            <input
              type="number"
              min={0}
              max={99}
              step={1}
              value={storeContext.default_cogs_bps / 100}
              onChange={(e) =>
                setStoreContext((prev) => ({
                  ...prev,
                  default_cogs_bps: Math.min(
                    9900,
                    Math.max(0, Math.round((Number(e.target.value) || 0) * 100))
                  ),
                }))
              }
              className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-cream/40 px-3.5 py-2 font-mono text-sm text-ink tabular-nums focus:outline-none focus:ring-2 focus:ring-charcoal"
            />
          </label>

          <label className="block space-y-1.5 lg:col-span-2">
            <span className="text-xs font-semibold text-charcoal">
              Nama Pemilik (Simulasi)
            </span>
            <input
              type="text"
              value={storeContext.owner_name}
              onChange={(e) =>
                setStoreContext((prev) => ({
                  ...prev,
                  owner_name: e.target.value,
                }))
              }
              className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-cream/40 px-3.5 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
            />
          </label>

          <label className="block space-y-1.5 lg:col-span-2">
            <span className="text-xs font-semibold text-charcoal">
              NPWP Simulasi
            </span>
            <input
              type="text"
              value={storeContext.fictional_npwp}
              onChange={(e) =>
                setStoreContext((prev) => ({
                  ...prev,
                  fictional_npwp: e.target.value,
                }))
              }
              className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-cream/40 px-3.5 py-2 font-mono text-sm text-ink tabular-nums focus:outline-none focus:ring-2 focus:ring-charcoal"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-5 border-t border-border-soft pt-4 lg:grid-cols-2">
          <div className="space-y-2.5">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-charcoal">
                Omzet Tahun Ini Sebelumnya (Rp)
              </span>
              <input
                type="number"
                min={0}
                step={1000000}
                value={storeContext.ytd_prior_revenue_idr}
                onChange={(e) =>
                  setStoreContext((prev) => ({
                    ...prev,
                    ytd_prior_revenue_idr: parseNonNegativeInt(e.target.value),
                  }))
                }
                className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-cream/40 px-3.5 py-2 font-mono text-sm text-ink tabular-nums focus:outline-none focus:ring-2 focus:ring-charcoal"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              {QUICK_YTD_PRESETS.map((preset) => {
                const selected = storeContext.ytd_prior_revenue_idr === preset.value;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() =>
                      setStoreContext((prev) => ({
                        ...prev,
                        ytd_prior_revenue_idr: preset.value,
                      }))
                    }
                    className={`min-h-[44px] rounded-full border px-3.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal ${
                      selected
                        ? "border-charcoal bg-charcoal text-lime"
                        : "border-charcoal/25 bg-cream text-charcoal hover:bg-cream-soft"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <span className="block text-xs font-semibold text-charcoal">
              Format Nama Kolom Saat Dikirim
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={headerMode === "canonical"}
                onClick={() => setHeaderMode("canonical")}
                className={`min-h-[44px] rounded-xl border px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal ${
                  headerMode === "canonical"
                    ? "border-charcoal bg-charcoal text-white"
                    : "border-charcoal/25 bg-cream/40 text-charcoal hover:bg-cream-soft"
                }`}
              >
                Kolom Standar
              </button>
              <button
                type="button"
                aria-pressed={headerMode === "schema_drift"}
                onClick={() => setHeaderMode("schema_drift")}
                className={`min-h-[44px] rounded-xl border px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal ${
                  headerMode === "schema_drift"
                    ? "border-charcoal bg-charcoal text-white"
                    : "border-charcoal/25 bg-cream/40 text-charcoal hover:bg-cream-soft"
                }`}
              >
                Kolom Berbeda
              </button>
            </div>
            <p className="font-mono text-[11px] leading-relaxed text-muted">
              {headerMode === "schema_drift"
                ? "Contoh kolom: ID Orderan, Omzet Bruto, Biaya Layanan Platform, Potongan Ekspedisi"
                : "Contoh kolom: order_id, gross_amount_idr, admin_fee_idr, shipping_charged_idr"}
            </p>
          </div>
        </div>
      </section>

      {/* 3. Live Deterministic Preview Strip */}
      <section
        aria-label="Ringkasan hasil hitung sementara"
        className="space-y-5 rounded-3xl bg-charcoal p-6 text-white sm:p-7"
      >
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-zinc-300">
              Estimasi potensi uang bisa diklaim (hitung langsung)
            </span>
            <div className="font-mono text-3xl font-extrabold tracking-tight text-lime tabular-nums sm:text-4xl">
              {formatRupiah(preview.summary.total_leakage_idr)}
            </div>
            <p className="text-xs text-zinc-300 tabular-nums">
              Admin: {formatRupiah(preview.summary.admin_discount_leakage_idr)} ·
              Retur COD: {formatRupiah(preview.summary.cod_return_leakage_idr)} ·
              Ongkir: {formatRupiah(preview.summary.shipping_discrepancy_idr)}
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <button
              type="button"
              disabled={rows.length === 0 || submitting}
              onClick={handleDownloadCsv}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-white/25 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/10 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Unduh CSV</span>
            </button>
            <button
              type="button"
              disabled={rows.length === 0 || submitting}
              onClick={handleRunCustomAudit}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-lime px-6 py-2.5 text-sm font-bold text-ink transition-all hover:bg-lime-hover active:scale-[0.98] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime"
            >
              {submitting ? (
                <>
                  <Loader2
                    className="h-4 w-4 shrink-0 motion-safe:animate-spin"
                    aria-hidden="true"
                  />
                  <span>Menjalankan pengecekan...</span>
                </>
              ) : (
                <>
                  <span>Jalankan Pengecekan Data Ini</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 border-t border-white/15 pt-5 sm:grid-cols-3">
          <div className="space-y-1">
            <span className="text-[11px] font-medium text-zinc-300">
              Total pesanan &amp; omzet simulasi
            </span>
            <p className="font-mono text-base font-bold text-white tabular-nums">
              {preview.summary.total_orders} pesanan ·{" "}
              {formatRupiah(preview.summary.gross_revenue_idr)}
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2 text-[11px]">
              <span className="font-medium text-zinc-300">
                Status batas pajak Rp500 jt
              </span>
              <span
                className={`font-mono font-bold ${
                  preview.summary.tax_status === "EXCEEDED_THRESHOLD"
                    ? "text-danger-dark"
                    : "text-lime"
                }`}
              >
                {taxStatusLabel}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/15">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  preview.summary.tax_status === "EXCEEDED_THRESHOLD"
                    ? "bg-danger-dark"
                    : "bg-lime"
                }`}
                style={{ width: `${ytdProgressPct}%` }}
              />
            </div>
            <p className="font-mono text-[11px] text-zinc-300 tabular-nums">
              {formatRupiah(preview.summary.ytd_total_revenue_idr)}
              {preview.summary.estimated_pph22_idr > 0
                ? ` · PPh 22 ${formatRupiah(preview.summary.estimated_pph22_idr)}`
                : ""}
            </p>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-medium text-zinc-300">
              Produk untung di bawah target
            </span>
            <p className="font-mono text-base font-bold text-white tabular-nums">
              {preview.summary.eroded_sku_count} produk perlu penyesuaian
            </p>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-zinc-300">
          Dengan melanjutkan, Anda menyetujui{" "}
          <Link href="/terms" className="font-medium text-white underline underline-offset-2">
            Syarat &amp; Ketentuan
          </Link>
          ,{" "}
          <Link href="/privacy" className="font-medium text-white underline underline-offset-2">
            Kebijakan Privasi
          </Link>
          , dan{" "}
          <Link href="/disclaimer" className="font-medium text-white underline underline-offset-2">
            Penafian Pajak
          </Link>{" "}
          kami.
        </p>
      </section>

      {/* 4. Interactive Order Editor */}
      <section aria-labelledby="order-editor-heading" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="order-editor-heading" className="text-lg font-bold text-ink">
              3. Daftar pesanan simulasi ({rows.length} baris)
            </h2>
            <p className="text-xs text-muted">
              Bukti timbangan aktif: <strong className="font-mono text-ink">{evidenceCount}/{MAX_EVIDENCE_IMAGES}</strong>. Kosongkan kolom Modal bila ingin menguji perkiraan modal otomatis ({storeContext.default_cogs_bps / 100}%).
            </p>
          </div>
          <button
            type="button"
            onClick={() => applyScenario(scenarioId)}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 self-start rounded-full border border-charcoal/25 bg-white px-4 text-xs font-semibold text-charcoal transition-colors hover:bg-cream-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Reset Skenario</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleAddCase("admin_overcharge")}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-charcoal/25 bg-white px-3.5 text-xs font-semibold text-ink transition-colors hover:bg-cream-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Admin Berlebih</span>
          </button>
          <button
            type="button"
            onClick={() => handleAddCase("cod_return")}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-charcoal/25 bg-white px-3.5 text-xs font-semibold text-ink transition-colors hover:bg-cream-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retur COD</span>
          </button>
          <button
            type="button"
            disabled={evidenceCount >= MAX_EVIDENCE_IMAGES}
            onClick={() => handleAddCase("shipping_mismatch")}
            title={
              evidenceCount >= MAX_EVIDENCE_IMAGES
                ? `Maksimal ${MAX_EVIDENCE_IMAGES} foto bukti timbangan`
                : "Tambah kasus selisih ongkir lengkap dengan bukti timbangan"
            }
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-charcoal/25 bg-white px-3.5 text-xs font-semibold text-ink transition-colors hover:bg-cream-soft disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Selisih Ongkir</span>
          </button>
          <button
            type="button"
            onClick={() => handleAddCase("low_margin")}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-charcoal/25 bg-white px-3.5 text-xs font-semibold text-ink transition-colors hover:bg-cream-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Margin Tipis</span>
          </button>
          <button
            type="button"
            onClick={() => handleAddCase("healthy")}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-charcoal/25 bg-white px-3.5 text-xs font-semibold text-ink transition-colors hover:bg-cream-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Pesanan Normal</span>
          </button>
        </div>

        {rows.length === 0 ? (
          <div className="space-y-4 rounded-3xl border border-dashed border-charcoal/35 bg-white px-6 py-12 text-center">
            <p className="text-base font-bold text-ink">
              Belum ada pesanan dalam simulasi ini
            </p>
            <p className="mx-auto max-w-md text-xs leading-relaxed text-muted">
              Tambahkan satu atau beberapa kasus uji di atas, atau pulihkan data awal skenario untuk mulai mencoba.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => handleAddCase("admin_overcharge")}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-lime px-5 text-xs font-bold text-ink transition-colors hover:bg-lime-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Tambah Kasus Uji</span>
              </button>
              <button
                type="button"
                onClick={() => applyScenario(scenarioId)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-charcoal/25 bg-cream px-5 text-xs font-semibold text-charcoal transition-colors hover:bg-cream-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Pulihkan Skenario</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <AnimatePresence initial={false}>
              {rows.map((row) => {
                const badges = preview.rowBadgesByRowId[row.id] ?? [];
                const isExpanded = Boolean(expandedLogistics[row.id]);
                const netPreview =
                  row.gross_amount_idr -
                  row.admin_fee_idr -
                  row.shipping_charged_idr;

                return (
                  <m.div
                    key={row.id}
                    layout
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                    className="rounded-2xl border border-border-soft bg-white p-4 sm:p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-soft pb-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-ink">
                          {row.order_id || "Pesanan Baru"}
                        </span>
                        <span className="rounded-full bg-cream-soft px-2.5 py-0.5 text-[11px] font-semibold text-charcoal">
                          {row.marketplace === "tiktok_shop"
                            ? "TikTok Shop"
                            : "Shopee"}
                        </span>
                        {badges.map((badge, bIdx) => (
                          <span
                            key={`${row.id}-b-${bIdx}`}
                            className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold ${getRowBadgeStyle(badge.kind)}`}
                          >
                            {badge.label}
                          </span>
                        ))}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="hidden font-mono text-xs text-muted tabular-nums sm:inline">
                          Cair: {formatRupiah(netPreview)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(row.id)}
                          aria-label={`Hapus pesanan ${row.order_id}`}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-charcoal transition-colors hover:bg-danger-soft hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-charcoal">
                          No. Pesanan
                        </span>
                        <input
                          type="text"
                          value={row.order_id}
                          onChange={(e) =>
                            updateRow(row.id, { order_id: e.target.value })
                          }
                          className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-cream/30 px-3 font-mono text-xs text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
                        />
                      </label>

                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-charcoal">
                          Platform
                        </span>
                        <select
                          value={row.marketplace}
                          onChange={(e) =>
                            updateRow(row.id, {
                              marketplace: e.target
                                .value as TransactionMarketplace,
                            })
                          }
                          className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-cream/30 px-3 py-2 text-xs leading-normal font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
                        >
                          <option value="shopee">Shopee (4%)</option>
                          <option value="tiktok_shop">TikTok Shop (3,25%)</option>
                        </select>
                      </label>

                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-charcoal">
                          Kode Produk
                        </span>
                        <input
                          type="text"
                          value={row.sku_code}
                          onChange={(e) =>
                            updateRow(row.id, { sku_code: e.target.value })
                          }
                          className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-cream/30 px-3 font-mono text-xs text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
                        />
                      </label>

                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-charcoal">
                          Jumlah (qty)
                        </span>
                        <input
                          type="number"
                          min={1}
                          value={row.quantity}
                          onChange={(e) =>
                            updateRow(row.id, {
                              quantity: Math.max(
                                1,
                                parseNonNegativeInt(e.target.value)
                              ),
                            })
                          }
                          className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-cream/30 px-3 font-mono text-xs text-ink tabular-nums focus:outline-none focus:ring-2 focus:ring-charcoal"
                        />
                      </label>

                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-charcoal">
                          Omzet Kotor (Rp)
                        </span>
                        <input
                          type="number"
                          min={0}
                          step={10000}
                          value={row.gross_amount_idr}
                          onChange={(e) =>
                            updateRow(row.id, {
                              gross_amount_idr: parseNonNegativeInt(
                                e.target.value
                              ),
                            })
                          }
                          className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-cream/30 px-3 font-mono text-xs text-ink tabular-nums focus:outline-none focus:ring-2 focus:ring-charcoal"
                        />
                      </label>

                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-charcoal">
                          Modal / HPP (Rp)
                        </span>
                        <input
                          type="number"
                          min={0}
                          step={10000}
                          value={row.cogs_idr ?? ""}
                          placeholder={`Otomatis ${storeContext.default_cogs_bps / 100}%`}
                          onChange={(e) =>
                            updateRow(row.id, {
                              cogs_idr: parseOptionalInt(e.target.value),
                            })
                          }
                          className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-cream/30 px-3 font-mono text-xs text-ink tabular-nums placeholder:font-sans placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-charcoal"
                        />
                      </label>
                    </div>

                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-charcoal">
                          Potongan Admin (Rp)
                        </span>
                        <input
                          type="number"
                          min={0}
                          step={1000}
                          value={row.admin_fee_idr}
                          onChange={(e) =>
                            updateRow(row.id, {
                              admin_fee_idr: parseNonNegativeInt(e.target.value),
                            })
                          }
                          className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-cream/30 px-3 font-mono text-xs text-ink tabular-nums focus:outline-none focus:ring-2 focus:ring-charcoal"
                        />
                      </label>

                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-charcoal">
                          Ongkir Ditagih (Rp)
                        </span>
                        <input
                          type="number"
                          min={0}
                          step={1000}
                          value={row.shipping_charged_idr}
                          onChange={(e) =>
                            updateRow(row.id, {
                              shipping_charged_idr: parseNonNegativeInt(
                                e.target.value
                              ),
                            })
                          }
                          className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-cream/30 px-3 font-mono text-xs text-ink tabular-nums focus:outline-none focus:ring-2 focus:ring-charcoal"
                        />
                      </label>

                      <div className="space-y-1">
                        <span className="text-[11px] font-semibold text-charcoal">
                          Status Pesanan
                        </span>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            aria-pressed={!row.is_cod_return}
                            onClick={() =>
                              updateRow(row.id, { is_cod_return: false })
                            }
                            className={`min-h-[44px] rounded-xl border text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal ${
                              !row.is_cod_return
                                ? "border-charcoal bg-charcoal text-white"
                                : "border-charcoal/25 bg-cream/30 text-charcoal hover:bg-cream-soft"
                            }`}
                          >
                            Normal
                          </button>
                          <button
                            type="button"
                            aria-pressed={row.is_cod_return}
                            onClick={() =>
                              updateRow(row.id, {
                                is_cod_return: true,
                                include_shipping_evidence: false,
                              })
                            }
                            className={`min-h-[44px] rounded-xl border text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal ${
                              row.is_cod_return
                                ? "border-danger bg-danger-soft text-danger"
                                : "border-charcoal/25 bg-cream/30 text-charcoal hover:bg-cream-soft"
                            }`}
                          >
                            Retur COD
                          </button>
                        </div>
                      </div>

                      <div className="flex items-end">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedLogistics((prev) => ({
                              ...prev,
                              [row.id]: !prev[row.id],
                            }))
                          }
                          aria-expanded={isExpanded}
                          className="inline-flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border border-charcoal/25 bg-cream-soft/70 px-3 text-xs font-semibold text-charcoal transition-colors hover:bg-cream-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
                        >
                          <span>Detail Kurir &amp; Timbangan</span>
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="mt-4 space-y-3 border-t border-border-soft pt-4">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                          <label className="block space-y-1">
                            <span className="text-[11px] font-semibold text-charcoal">
                              Nomor Resi
                            </span>
                            <input
                              type="text"
                              value={row.tracking_number}
                              placeholder="Mis. SG-JNE-001"
                              onChange={(e) =>
                                updateRow(row.id, {
                                  tracking_number: e.target.value,
                                })
                              }
                              className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-cream/30 px-3 font-mono text-xs text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
                            />
                          </label>

                          <label className="block space-y-1">
                            <span className="text-[11px] font-semibold text-charcoal">
                              Kurir
                            </span>
                            <select
                              value={row.courier}
                              onChange={(e) =>
                                updateRow(row.id, { courier: e.target.value })
                              }
                              className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-cream/30 px-3 py-2 text-xs leading-normal font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
                            >
                              {SUPPORTED_COURIERS.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="block space-y-1">
                            <span className="text-[11px] font-semibold text-charcoal">
                              Kota Asal
                            </span>
                            <select
                              value={row.origin_city}
                              onChange={(e) =>
                                updateRow(row.id, {
                                  origin_city: e.target.value,
                                })
                              }
                              className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-cream/30 px-3 py-2 text-xs leading-normal text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
                            >
                              {SUPPORTED_CITIES.map((city) => (
                                <option key={city} value={city}>
                                  {city}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="block space-y-1">
                            <span className="text-[11px] font-semibold text-charcoal">
                              Kota Tujuan
                            </span>
                            <select
                              value={row.destination_city}
                              onChange={(e) =>
                                updateRow(row.id, {
                                  destination_city: e.target.value,
                                })
                              }
                              className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-cream/30 px-3 py-2 text-xs leading-normal text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
                            >
                              {SUPPORTED_CITIES.map((city) => (
                                <option key={city} value={city}>
                                  {city}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="block space-y-1">
                            <span className="text-[11px] font-semibold text-charcoal">
                              Berat Ditagih (gram)
                            </span>
                            <input
                              type="number"
                              min={0}
                              step={100}
                              value={row.billed_weight_gram ?? ""}
                              onChange={(e) =>
                                updateRow(row.id, {
                                  billed_weight_gram: parseOptionalInt(
                                    e.target.value
                                  ),
                                })
                              }
                              className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-cream/30 px-3 font-mono text-xs text-ink tabular-nums focus:outline-none focus:ring-2 focus:ring-charcoal"
                            />
                          </label>
                        </div>

                        {!row.is_cod_return && (
                          <div className="flex flex-col gap-3 rounded-xl border border-border-soft bg-cream-soft/60 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 text-xs font-semibold text-ink">
                              <input
                                type="checkbox"
                                checked={row.include_shipping_evidence}
                                onChange={(e) =>
                                  handleToggleEvidence(row, e.target.checked)
                                }
                                className="h-4 w-4 rounded border-charcoal accent-charcoal"
                              />
                              <span>
                                Lampirkan bukti timbangan untuk cek selisih ongkir
                              </span>
                            </label>

                            {row.include_shipping_evidence && (
                              <label className="flex items-center gap-2 text-xs font-semibold text-charcoal">
                                <span>Berat Asli (gram):</span>
                                <input
                                  type="number"
                                  min={1}
                                  step={50}
                                  value={row.actual_weight_gram ?? ""}
                                  onChange={(e) =>
                                    updateRow(row.id, {
                                      actual_weight_gram: parseOptionalInt(
                                        e.target.value
                                      ),
                                    })
                                  }
                                  className="min-h-[44px] w-28 rounded-xl border border-charcoal/45 bg-white px-3 font-mono text-xs text-ink tabular-nums focus:outline-none focus:ring-2 focus:ring-charcoal"
                                />
                              </label>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </m.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </section>
    </div>
  );
}
