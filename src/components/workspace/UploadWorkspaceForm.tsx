"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  FileSpreadsheet,
  ImagePlus,
  Loader2,
  Play,
  Settings2,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import {
  DEFAULT_STORE_CONTEXT,
  formatBpsPercent,
  formatRupiah,
} from "@/lib/domain/types";

const MAX_IMAGES = 3;
const MAX_TOTAL_BYTES = 4 * 1024 * 1024;
const MAX_FILE_BYTES = 2 * 1024 * 1024;

interface CompressedImage {
  file: File;
  originalBytes: number;
  compressedBytes: number;
  trackingNumber: string;
}

async function compressImageFile(file: File): Promise<CompressedImage> {
  const originalBytes = file.size;
  if (typeof window === "undefined") {
    return {
      file,
      originalBytes,
      compressedBytes: file.size,
      trackingNumber: "",
    };
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 1280;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve({
          file,
          originalBytes,
          compressedBytes: file.size,
          trackingNumber: "",
        });
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);

      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve({
              file,
              originalBytes,
              compressedBytes: file.size,
              trackingNumber: "",
            });
            return;
          }
          const newName = file.name.replace(/\.[^.]+$/, ".jpg");
          const compressed = new File([blob], newName, { type: "image/jpeg" });
          resolve({
            file: compressed,
            originalBytes,
            compressedBytes: compressed.size,
            trackingNumber: "",
          });
        },
        "image/jpeg",
        0.78
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({
        file,
        originalBytes,
        compressedBytes: file.size,
        trackingNumber: "",
      });
    };

    img.src = objectUrl;
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function UploadWorkspaceForm() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [storeName, setStoreName] = useState(DEFAULT_STORE_CONTEXT.store_name);
  const [ownerName, setOwnerName] = useState(DEFAULT_STORE_CONTEXT.owner_name);
  const [fictionalNpwp, setFictionalNpwp] = useState(
    DEFAULT_STORE_CONTEXT.fictional_npwp
  );
  const [address, setAddress] = useState(DEFAULT_STORE_CONTEXT.address);
  const [ytdPrior, setYtdPrior] = useState(
    String(DEFAULT_STORE_CONTEXT.ytd_prior_revenue_idr)
  );
  const [targetMarginPct, setTargetMarginPct] = useState(
    String(DEFAULT_STORE_CONTEXT.target_margin_bps / 100)
  );
  const [defaultCogsPct, setDefaultCogsPct] = useState(
    String(DEFAULT_STORE_CONTEXT.default_cogs_bps / 100)
  );

  const [reportFile, setReportFile] = useState<File | null>(null);
  const [images, setImages] = useState<CompressedImage[]>([]);
  const [compressingImages, setCompressingImages] = useState(false);

  function buildStoreContextPayload() {
    const parsedYtd = Math.max(0, Math.trunc(Number(ytdPrior) || 0));
    const parsedTargetBps = Math.min(
      9500,
      Math.max(0, Math.round((Number(targetMarginPct) || 15) * 100))
    );
    const parsedCogsBps = Math.min(
      9900,
      Math.max(0, Math.round((Number(defaultCogsPct) || 65) * 100))
    );
    return {
      store_name: storeName.trim() || DEFAULT_STORE_CONTEXT.store_name,
      owner_name: ownerName.trim() || DEFAULT_STORE_CONTEXT.owner_name,
      fictional_npwp:
        fictionalNpwp.trim() || DEFAULT_STORE_CONTEXT.fictional_npwp,
      address: address.trim() || DEFAULT_STORE_CONTEXT.address,
      ytd_prior_revenue_idr: parsedYtd,
      target_margin_bps: parsedTargetBps,
      default_cogs_bps: parsedCogsBps,
    };
  }

  async function launchDemo(preset: "standard" | "schema_drift") {
    setError(null);
    setSubmitting(preset);
    try {
      const res = await fetch("/api/v1/audits/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          use_demo: true,
          preset,
          store_context: buildStoreContextPayload(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error ?? "Gagal membuat Settlement Batch demo.");
        setSubmitting(null);
        return;
      }
      router.push(`/workspace/${encodeURIComponent(data.thread_id)}`);
    } catch {
      setError("Koneksi gagal. Periksa jaringan dan coba kembali.");
      setSubmitting(null);
    }
  }

  async function handleImageSelection(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    const selected = Array.from(fileList);
    if (images.length + selected.length > MAX_IMAGES) {
      setError(`Maksimal ${MAX_IMAGES} foto Shipping Evidence.`);
      return;
    }

    setCompressingImages(true);
    try {
      const next: CompressedImage[] = [];
      for (const f of selected) {
        if (!["image/png", "image/jpeg", "image/webp"].includes(f.type)) {
          setError(`Format gambar tidak didukung: ${f.name}`);
          continue;
        }
        next.push(await compressImageFile(f));
      }
      setImages((prev) => [...prev, ...next].slice(0, MAX_IMAGES));
    } finally {
      setCompressingImages(false);
    }
  }

  async function handleCustomUpload(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!reportFile) {
      setError("Pilih file laporan .csv atau .xlsx terlebih dahulu.");
      return;
    }
    if (reportFile.size > MAX_FILE_BYTES) {
      setError("Ukuran file laporan melebihi batas maksimum 2 MB.");
      return;
    }

    const totalBytes =
      reportFile.size + images.reduce((acc, i) => acc + i.compressedBytes, 0);
    if (totalBytes >= MAX_TOTAL_BYTES) {
      setError(
        `Total ukuran unggahan (${formatBytes(totalBytes)}) melebihi batas 4 MB.`
      );
      return;
    }

    setSubmitting("custom");
    try {
      const formData = new FormData();
      formData.append("file", reportFile);
      formData.append(
        "store_context",
        JSON.stringify(buildStoreContextPayload())
      );
      for (const img of images) {
        formData.append("images", img.file);
      }
      if (images.length > 0) {
        formData.append(
          "image_tracking_numbers",
          JSON.stringify(
            images.map((img) => img.trackingNumber.trim() || null)
          )
        );
      }

      const res = await fetch("/api/v1/audits/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error ?? "Gagal memproses unggahan laporan.");
        setSubmitting(null);
        return;
      }
      router.push(`/workspace/${encodeURIComponent(data.thread_id)}`);
    } catch {
      setError("Koneksi gagal saat mengunggah laporan.");
      setSubmitting(null);
    }
  }

  const totalSelectedBytes =
    (reportFile?.size ?? 0) +
    images.reduce((sum, img) => sum + img.compressedBytes, 0);

  return (
    <div className="space-y-8">
      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-red-300 bg-red-50 px-5 py-4 text-sm text-red-900"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Demo Presets */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="bg-charcoal text-white rounded-3xl p-7 flex flex-col justify-between border border-charcoal-deep shadow-sm">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-lime text-ink px-3 py-1 text-xs font-bold mb-4">
              <Play className="w-3.5 h-3.5" />
              100% SINTETIS • 25 ORDER
            </span>
            <h2 className="text-2xl font-bold tracking-tight mb-2">
              Demo Utama
            </h2>
            <p className="text-sm text-zinc-300 leading-relaxed mb-6">
              Data gabungan Shopee &amp; TikTok Shop untuk{" "}
              <strong className="text-white">Kopi Nusantara Sintetis</strong>{" "}
              (omzet Rp38.000.000, YTD Rp480.000.000 / 96% ambang PMK 37/2025)
              dengan temuan diskon admin, retur COD, 3 foto bukti ongkir, dan
              erosi margin SKU.
            </p>
          </div>
          <button
            type="button"
            disabled={submitting !== null}
            onClick={() => launchDemo("standard")}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-lime hover:bg-lime-hover disabled:opacity-60 text-ink font-semibold px-5 py-3.5 transition-colors cursor-pointer"
          >
            {submitting === "standard" ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Membuat Settlement Batch...
              </>
            ) : (
              <>
                Jalankan Demo Utama
                <Play className="w-4 h-4" />
              </>
            )}
          </button>
        </div>

        <div className="bg-white rounded-3xl p-7 flex flex-col justify-between border border-border-soft shadow-sm">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-cream-soft text-charcoal px-3 py-1 text-xs font-bold mb-4 border border-border-soft">
              <Sparkles className="w-3.5 h-3.5" />
              SCHEMA DRIFT • 12 ORDER
            </span>
            <h2 className="text-2xl font-bold tracking-tight text-ink mb-2">
              Demo Schema-Drift
            </h2>
            <p className="text-sm text-muted leading-relaxed mb-6">
              Dataset 12 transaksi dengan header Bahasa Indonesia berubah
              (mis. <span className="font-mono text-xs">ID Orderan</span>,{" "}
              <span className="font-mono text-xs">Omzet Bruto</span>,{" "}
              <span className="font-mono text-xs">Biaya Layanan Platform</span>)
              untuk menguji inferensi <strong>Schema Mapping</strong> dan cache
              SHA-256.
            </p>
          </div>
          <button
            type="button"
            disabled={submitting !== null}
            onClick={() => launchDemo("schema_drift")}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-charcoal hover:bg-charcoal-deep disabled:opacity-60 text-white font-semibold px-5 py-3.5 transition-colors cursor-pointer"
          >
            {submitting === "schema_drift" ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Membuat Settlement Batch...
              </>
            ) : (
              <>
                Jalankan Demo Schema-Drift
                <Sparkles className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </section>

      {/* Editable Store Context */}
      <section className="bg-white rounded-3xl p-7 border border-border-soft shadow-sm">
        <div className="flex items-center gap-2.5 mb-5">
          <div className="w-9 h-9 rounded-full bg-cream-soft flex items-center justify-center text-charcoal">
            <Settings2 className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-ink">
              Store Context (Default &amp; Profil Sintetis)
            </h2>
            <p className="text-xs text-muted">
              Digunakan untuk Tax Threshold Radar PMK 37/2025 dan estimasi HPP
              bila kolom <span className="font-mono">cogs_idr</span> kosong.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-charcoal">Nama Toko</span>
            <input
              type="text"
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              className="w-full rounded-xl border border-border-soft bg-cream/60 px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-charcoal">
              Nama Pemilik (Sintetis)
            </span>
            <input
              type="text"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className="w-full rounded-xl border border-border-soft bg-cream/60 px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-charcoal">
              NPWP Fiktif
            </span>
            <input
              type="text"
              value={fictionalNpwp}
              onChange={(e) => setFictionalNpwp(e.target.value)}
              className="w-full rounded-xl border border-border-soft bg-cream/60 px-3.5 py-2.5 text-sm font-mono text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
            />
          </label>
          <label className="block space-y-1.5 md:col-span-2 lg:col-span-2">
            <span className="text-xs font-semibold text-charcoal">Alamat Toko</span>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-xl border border-border-soft bg-cream/60 px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-charcoal">
              Omzet YTD Sebelumnya (Rp)
            </span>
            <input
              type="number"
              min={0}
              step={1000000}
              value={ytdPrior}
              onChange={(e) => setYtdPrior(e.target.value)}
              className="w-full rounded-xl border border-border-soft bg-cream/60 px-3.5 py-2.5 text-sm font-mono tabular-nums text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
            />
            <span className="text-[11px] font-mono text-muted">
              {formatRupiah(Math.max(0, Math.trunc(Number(ytdPrior) || 0)))}
            </span>
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-charcoal">
              Target Margin Minimum (%)
            </span>
            <input
              type="number"
              min={0}
              max={95}
              step={0.5}
              value={targetMarginPct}
              onChange={(e) => setTargetMarginPct(e.target.value)}
              className="w-full rounded-xl border border-border-soft bg-cream/60 px-3.5 py-2.5 text-sm font-mono tabular-nums text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
            />
            <span className="text-[11px] font-mono text-muted">
              {Math.round((Number(targetMarginPct) || 0) * 100)} bps (
              {formatBpsPercent(
                Math.round((Number(targetMarginPct) || 0) * 100)
              )}
              )
            </span>
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-charcoal">
              Estimasi Default HPP/COGS (%)
            </span>
            <input
              type="number"
              min={0}
              max={99}
              step={1}
              value={defaultCogsPct}
              onChange={(e) => setDefaultCogsPct(e.target.value)}
              className="w-full rounded-xl border border-border-soft bg-cream/60 px-3.5 py-2.5 text-sm font-mono tabular-nums text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
            />
            <span className="text-[11px] font-mono text-muted">
              {Math.round((Number(defaultCogsPct) || 0) * 100)} bps (dipakai bila
              COGS kosong)
            </span>
          </label>
        </div>
      </section>

      {/* Custom Upload Form */}
      <form
        onSubmit={handleCustomUpload}
        className="bg-white rounded-3xl p-7 border border-border-soft shadow-sm space-y-6"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-full bg-lime flex items-center justify-center text-ink">
            <Upload className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-ink">
              Unggah Laporan Sendiri (.csv / .xlsx)
            </h2>
            <p className="text-xs text-muted">
              Maks. 200 baris transaksi, file maks. 2 MB, hingga 3 foto bukti
              ongkir (dikompresi otomatis di browser, total &lt; 4 MB).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border-soft bg-cream/50 hover:bg-cream px-5 py-8 text-center cursor-pointer transition-colors">
            <FileSpreadsheet className="w-7 h-7 text-charcoal" />
            <span className="text-sm font-semibold text-ink">
              {reportFile ? reportFile.name : "Pilih file CSV atau Excel (.xlsx)"}
            </span>
            <span className="text-xs text-muted font-mono">
              {reportFile
                ? formatBytes(reportFile.size)
                : "Maks. 2 MB • 200 baris"}
            </span>
            <input
              type="file"
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              onChange={(e) => {
                setError(null);
                const file = e.target.files?.[0] ?? null;
                setReportFile(file);
              }}
            />
          </label>

          <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border-soft bg-cream/50 hover:bg-cream px-5 py-8 text-center cursor-pointer transition-colors">
            <ImagePlus className="w-7 h-7 text-charcoal" />
            <span className="text-sm font-semibold text-ink">
              {compressingImages
                ? "Mengompresi gambar..."
                : `Tambah Foto Bukti (${images.length}/${MAX_IMAGES})`}
            </span>
            <span className="text-xs text-muted">
              Opsional • PNG, JPEG, WebP • dikompresi klien
            </span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              disabled={images.length >= MAX_IMAGES || compressingImages}
              className="sr-only"
              onChange={(e) => {
                void handleImageSelection(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
        </div>

        {images.length > 0 && (
          <div className="space-y-2.5">
            {images.map((img, idx) => (
              <div
                key={`${img.file.name}-${idx}`}
                className="flex flex-col sm:flex-row sm:items-center gap-2.5 rounded-2xl bg-cream-soft border border-border-soft px-4 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0 sm:flex-1">
                  <span className="font-medium text-ink truncate">
                    {img.file.name}
                  </span>
                  <span className="font-mono text-muted shrink-0">
                    {formatBytes(img.compressedBytes)}
                  </span>
                </div>
                <input
                  type="text"
                  value={img.trackingNumber}
                  onChange={(e) => {
                    const val = e.target.value;
                    setImages((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, trackingNumber: val } : item
                      )
                    );
                  }}
                  placeholder="No. Resi (opsional)"
                  aria-label={`No. Resi untuk ${img.file.name}`}
                  maxLength={128}
                  className="w-full sm:w-56 rounded-xl border border-border-soft bg-white px-3 py-1.5 text-xs font-mono text-ink placeholder:font-sans placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-charcoal"
                />
                <button
                  type="button"
                  onClick={() =>
                    setImages((prev) => prev.filter((_, i) => i !== idx))
                  }
                  aria-label={`Hapus ${img.file.name}`}
                  className="self-end sm:self-center text-muted hover:text-ink cursor-pointer p-1"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-border-soft">
          <div className="text-xs text-muted font-mono">
            Total muatan: {formatBytes(totalSelectedBytes)} / 4.00 MB
          </div>
          <button
            type="submit"
            disabled={submitting !== null || compressingImages || !reportFile}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-lime hover:bg-lime-hover disabled:opacity-50 text-ink font-semibold px-6 py-3 transition-colors cursor-pointer"
          >
            {submitting === "custom" ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Mengunggah...
              </>
            ) : (
              <>
                Buat Settlement Batch
                <Upload className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
