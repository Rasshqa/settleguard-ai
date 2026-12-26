"use client";

import { useState, type DragEvent, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, m } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  FileSpreadsheet,
  GitBranch,
  ImagePlus,
  Loader2,
  Play,
  Settings2,
  Upload,
  X,
} from "lucide-react";
import { EASE_OUT_EXPO } from "@/components/landing/LandingMotionProvider";
import {
  DEFAULT_STORE_CONTEXT,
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

interface ActionableError {
  message: string;
  fix: string;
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
  const [error, setError] = useState<ActionableError | null>(null);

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
  const [draggingReport, setDraggingReport] = useState(false);
  const [draggingImages, setDraggingImages] = useState(false);

  const completedSteps = reportFile ? 2 : 0;

  function handleReportDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setDraggingReport(false);
    setError(null);
    const file = e.dataTransfer.files?.[0] ?? null;
    if (!file) return;
    if (!/\.(csv|xlsx)$/i.test(file.name)) {
      setError({
        message: "Format file belum didukung.",
        fix: "Simpan ulang laporan penjualan dari Shopee atau TikTok Shop dalam format .csv atau .xlsx lalu pilih kembali.",
      });
      return;
    }
    setReportFile(file);
  }

  function handleImageDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setDraggingImages(false);
    void handleImageSelection(e.dataTransfer.files);
  }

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
        setError({
          message: data?.error ?? "Data contoh gagal dibuka.",
          fix: "Tunggu beberapa saat lalu tekan tombol data contoh sekali lagi, atau periksa koneksi internet Anda.",
        });
        setSubmitting(null);
        return;
      }
      router.push(`/workspace/${encodeURIComponent(data.thread_id)}`);
    } catch {
      setError({
        message: "Koneksi internet terputus saat membuka data contoh.",
        fix: "Pastikan perangkat terhubung ke internet lalu tekan tombol data contoh kembali.",
      });
      setSubmitting(null);
    }
  }

  async function handleImageSelection(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    const selected = Array.from(fileList);
    if (images.length + selected.length > MAX_IMAGES) {
      setError({
        message: `Maksimal ${MAX_IMAGES} foto resi atau timbangan.`,
        fix: "Hapus salah satu foto yang sudah ada terlebih dahulu jika ingin menggantinya.",
      });
      return;
    }

    setCompressingImages(true);
    try {
      const next: CompressedImage[] = [];
      for (const f of selected) {
        if (!["image/png", "image/jpeg", "image/webp"].includes(f.type)) {
          setError({
            message: `Format gambar "${f.name}" tidak didukung.`,
            fix: "Gunakan foto berformat PNG, JPG/JPEG, atau WebP.",
          });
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
      setError({
        message: "File laporan belum dipilih.",
        fix: "Klik kotak 'Pilih file laporan' di atas untuk memasukkan file .csv atau .xlsx dari toko Anda.",
      });
      return;
    }
    if (reportFile.size > MAX_FILE_BYTES) {
      setError({
        message: "Ukuran file laporan terlalu besar (melebihi 2 MB).",
        fix: "Pilih rentang tanggal laporan yang lebih pendek atau simpan hingga maksimal 200 pesanan per file.",
      });
      return;
    }

    const totalBytes =
      reportFile.size + images.reduce((acc, i) => acc + i.compressedBytes, 0);
    if (totalBytes >= MAX_TOTAL_BYTES) {
      setError({
        message: `Total ukuran file (${formatBytes(totalBytes)}) melebihi batas 4 MB.`,
        fix: "Kurangi jumlah foto bukti atau gunakan file laporan dengan ukuran lebih kecil.",
      });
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
        setError({
          message: data?.error ?? "Laporan belum berhasil diproses.",
          fix: "Pastikan file memiliki kolom nomor pesanan dan nominal penjualan yang valid, lalu coba unggah kembali.",
        });
        setSubmitting(null);
        return;
      }
      router.push(`/workspace/${encodeURIComponent(data.thread_id)}`);
    } catch {
      setError({
        message: "Koneksi gagal saat mengunggah laporan.",
        fix: "Periksa koneksi internet Anda lalu tekan tombol Mulai Cek Laporan kembali.",
      });
      setSubmitting(null);
    }
  }

  const totalSelectedBytes =
    (reportFile?.size ?? 0) +
    images.reduce((sum, img) => sum + img.compressedBytes, 0);

  return (
    <div className="space-y-10">
      <div
        aria-label="Tahapan memulai pengecekan"
        className="grid gap-3 border-y border-border-soft py-4 text-xs sm:grid-cols-3 sm:text-sm"
      >
        <div className="flex items-center gap-2.5 font-semibold text-ink">
          <span
            className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold ${
              completedSteps >= 1 ? "bg-lime text-ink" : "bg-charcoal text-lime"
            }`}
          >
            1
          </span>
          <span>Pilih data contoh atau file toko</span>
        </div>
        <div className="flex items-center gap-2.5 font-medium text-charcoal">
          <span
            className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold ${
              completedSteps >= 2
                ? "bg-lime text-ink"
                : "bg-cream-soft text-charcoal"
            }`}
          >
            2
          </span>
          <span>Sesuaikan profil toko (opsional)</span>
        </div>
        <div className="flex items-center gap-2.5 font-medium text-muted">
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-cream-soft font-mono text-xs font-bold text-muted">
            3
          </span>
          <span>Sistem hitung selisih &amp; pajak otomatis</span>
        </div>
      </div>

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

      <section aria-labelledby="demo-presets-heading" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="demo-presets-heading" className="text-lg font-bold text-ink">
            Mulai cepat dengan data contoh
          </h2>
          <span className="text-xs text-muted">
            100% data simulasi, tanpa data pribadi asli
          </span>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="flex flex-col justify-between rounded-3xl bg-charcoal p-6 text-white sm:p-7">
            <div className="space-y-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-lime">
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                25 pesanan · contoh lengkap
              </span>
              <h3 className="text-2xl font-extrabold tracking-tight">
                Data Toko Contoh
              </h3>
              <p className="text-sm leading-relaxed text-zinc-300">
                Contoh toko{" "}
                <strong className="text-white">Kopi Nusantara Sintetis</strong>{" "}
                dengan potongan admin berlebih, ongkir retur COD, 3 foto resi,
                margin produk tipis, dan omzet mendekati batas pajak Rp500 juta.
              </p>
            </div>
            <button
              type="button"
              disabled={submitting !== null}
              onClick={() => launchDemo("standard")}
              className="mt-6 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-lime px-5 py-3 text-sm font-bold text-ink transition-all duration-150 hover:bg-lime-hover active:scale-[0.98] disabled:opacity-60"
            >
              {submitting === "standard" ? (
                <>
                  <Loader2
                    className="h-4 w-4 motion-safe:animate-spin"
                    aria-hidden="true"
                  />
                  Menyiapkan hasil...
                </>
              ) : (
                <>
                  <span>Coba Data Toko Contoh</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>
          </div>

          <div className="flex flex-col justify-between rounded-3xl border border-border-soft bg-white p-6 sm:p-7">
            <div className="space-y-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-charcoal">
                <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                12 pesanan · kolom berbeda
              </span>
              <h3 className="text-2xl font-extrabold tracking-tight text-ink">
                Coba Format Kolom Berbeda
              </h3>
              <p className="text-sm leading-relaxed text-muted">
                Contoh laporan dengan nama kolom yang berbeda dari standar (mis.{" "}
                <span className="font-mono text-xs text-ink">ID Orderan</span>,{" "}
                <span className="font-mono text-xs text-ink">Omzet Bruto</span>)
                untuk melihat cara sistem mengenalinya otomatis.
              </p>
            </div>
            <button
              type="button"
              disabled={submitting !== null}
              onClick={() => launchDemo("schema_drift")}
              className="mt-6 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-charcoal px-5 py-3 text-sm font-semibold text-white transition-all duration-150 hover:bg-charcoal-deep active:scale-[0.98] disabled:opacity-60"
            >
              {submitting === "schema_drift" ? (
                <>
                  <Loader2
                    className="h-4 w-4 motion-safe:animate-spin"
                    aria-hidden="true"
                  />
                  Menyiapkan hasil...
                </>
              ) : (
                <>
                  <span>Coba Format Kolom Berbeda</span>
                  <GitBranch className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      <form
        onSubmit={handleCustomUpload}
        className="space-y-8 border-t border-border-soft pt-8"
      >
        <div className="space-y-1">
          <h2 className="text-xl font-extrabold text-ink">
            Atau unggah laporan toko Anda sendiri
          </h2>
          <p className="text-sm text-muted">
            Maksimal 200 pesanan, ukuran file laporan maksimal 2 MB, dan hingga
            3 foto resi atau timbangan (opsional).
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="relative">
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDraggingReport(true);
              }}
              onDragLeave={() => setDraggingReport(false)}
              onDrop={handleReportDrop}
              className={`flex min-h-[156px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-5 py-8 text-center transition-colors focus-within:ring-2 focus-within:ring-charcoal ${
                draggingReport
                  ? "border-charcoal bg-lime/30"
                  : reportFile
                    ? "border-charcoal bg-cream-soft"
                    : "border-border-soft bg-white hover:bg-cream-soft/60"
              }`}
            >
              <FileSpreadsheet
                className="h-7 w-7 text-charcoal"
                aria-hidden="true"
              />
              <span className="break-all text-sm font-bold text-ink">
                {reportFile
                  ? reportFile.name
                  : "Pilih file laporan (.csv atau .xlsx)"}
              </span>
              <span className="text-xs text-muted">
                {reportFile
                  ? `${formatBytes(reportFile.size)} · Siap dicek`
                  : "Seret file ke sini atau klik untuk memilih"}
              </span>
              <input
                type="file"
                accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="sr-only"
                onChange={(e) => {
                  setError(null);
                  setReportFile(e.target.files?.[0] ?? null);
                }}
              />
            </label>
            {reportFile && (
              <button
                type="button"
                onClick={() => setReportFile(null)}
                aria-label={`Hapus file ${reportFile.name}`}
                className="absolute top-2.5 right-2.5 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-border-soft bg-white text-charcoal transition-colors hover:bg-cream-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <label
            onDragOver={(e) => {
              e.preventDefault();
              if (images.length < MAX_IMAGES && !compressingImages) {
                setDraggingImages(true);
              }
            }}
            onDragLeave={() => setDraggingImages(false)}
            onDrop={handleImageDrop}
            className={`flex min-h-[156px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-5 py-8 text-center transition-colors focus-within:ring-2 focus-within:ring-charcoal ${
              draggingImages
                ? "border-charcoal bg-lime/30"
                : "border-border-soft bg-white hover:bg-cream-soft/60"
            }`}
          >
            <ImagePlus className="h-7 w-7 text-charcoal" aria-hidden="true" />
            <span className="text-sm font-bold text-ink">
              {compressingImages
                ? "Mengecilkan ukuran foto..."
                : `Foto resi atau timbangan (${images.length}/${MAX_IMAGES})`}
            </span>
            <span className="text-xs text-muted">
              Opsional: tambahkan jika ingin cek selisih berat paket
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

        <AnimatePresence initial={false}>
          {images.length > 0 && (
            <div className="space-y-2.5">
              {images.map((img, idx) => (
                <m.div
                  key={`${img.file.name}-${idx}`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                  className="flex flex-col gap-2.5 rounded-2xl border border-border-soft bg-cream-soft px-4 py-2.5 text-xs sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-center gap-2 sm:flex-1">
                    <span className="truncate font-semibold text-ink">
                      {img.file.name}
                    </span>
                    <span className="shrink-0 font-mono text-muted">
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
                    className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-white px-3 py-2 font-mono text-xs text-ink placeholder:font-sans placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-charcoal sm:w-56"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setImages((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label={`Hapus ${img.file.name}`}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center self-end rounded-xl text-charcoal transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal sm:self-center"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </m.div>
              ))}
            </div>
          )}
        </AnimatePresence>

        <details className="border-t border-border-soft pt-5">
          <summary className="inline-flex min-h-[44px] items-center gap-2 text-sm font-bold text-ink hover:text-charcoal">
            <Settings2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Ubah profil toko &amp; modal rata-rata (opsional)</span>
          </summary>

          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-charcoal">
                Nama Toko
              </span>
              <input
                type="text"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-white px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-charcoal">
                Nama Pemilik
              </span>
              <input
                type="text"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-white px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-charcoal">
                Nomor NPWP (boleh kosong / contoh)
              </span>
              <input
                type="text"
                value={fictionalNpwp}
                onChange={(e) => setFictionalNpwp(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-white px-3.5 py-2.5 font-mono text-sm text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
              />
            </label>
            <label className="block space-y-1.5 md:col-span-2">
              <span className="text-xs font-semibold text-charcoal">
                Alamat Toko
              </span>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-white px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-charcoal"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-charcoal">
                Omzet Tahun Ini Sebelumnya (Rp)
              </span>
              <input
                type="number"
                min={0}
                step={1000000}
                value={ytdPrior}
                onChange={(e) => setYtdPrior(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-white px-3.5 py-2.5 font-mono text-sm text-ink tabular-nums focus:outline-none focus:ring-2 focus:ring-charcoal"
              />
              <span className="text-[11px] font-mono text-muted">
                {formatRupiah(Math.max(0, Math.trunc(Number(ytdPrior) || 0)))}
              </span>
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-charcoal">
                Target Untung Minimum (%)
              </span>
              <input
                type="number"
                min={0}
                max={95}
                step={0.5}
                value={targetMarginPct}
                onChange={(e) => setTargetMarginPct(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-white px-3.5 py-2.5 font-mono text-sm text-ink tabular-nums focus:outline-none focus:ring-2 focus:ring-charcoal"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-charcoal">
                Perkiraan Modal Barang (%)
              </span>
              <input
                type="number"
                min={0}
                max={99}
                step={1}
                value={defaultCogsPct}
                onChange={(e) => setDefaultCogsPct(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-charcoal/45 bg-white px-3.5 py-2.5 font-mono text-sm text-ink tabular-nums focus:outline-none focus:ring-2 focus:ring-charcoal"
              />
              <span className="text-[11px] text-muted">
                Dipakai bila kolom modal di laporan Anda kosong.
              </span>
            </label>
          </div>
        </details>

        <div className="space-y-3 border-t border-border-soft pt-5">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <span className="font-mono text-xs text-muted">
              Total ukuran: {formatBytes(totalSelectedBytes)} / 4.00 MB
            </span>
            <button
              type="submit"
              disabled={submitting !== null || compressingImages || !reportFile}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-lime px-7 py-3 text-sm font-bold text-ink transition-all duration-150 hover:bg-lime-hover active:scale-[0.98] disabled:opacity-50"
            >
              {submitting === "custom" ? (
                <>
                  <Loader2
                    className="h-4 w-4 motion-safe:animate-spin"
                    aria-hidden="true"
                  />
                  Memulai pengecekan...
                </>
              ) : (
                <>
                  <span>Mulai Cek Laporan</span>
                  <Upload className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>
          </div>

          <p className="text-xs leading-relaxed text-muted">
            Dengan melanjutkan, Anda menyetujui{" "}
            <Link
              href="/terms"
              className="font-medium text-ink underline underline-offset-2"
            >
              Syarat &amp; Ketentuan
            </Link>
            ,{" "}
            <Link
              href="/privacy"
              className="font-medium text-ink underline underline-offset-2"
            >
              Kebijakan Privasi
            </Link>
            , dan{" "}
            <Link
              href="/disclaimer"
              className="font-medium text-ink underline underline-offset-2"
            >
              Penafian Pajak
            </Link>{" "}
            kami.
          </p>
        </div>
      </form>
    </div>
  );
}
