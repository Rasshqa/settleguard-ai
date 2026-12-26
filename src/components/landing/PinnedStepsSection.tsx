"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, m } from "framer-motion";
import { Calculator, CheckCircle2, FileDown, Upload } from "lucide-react";
import { EASE_OUT_EXPO } from "./LandingMotionProvider";

interface StepItem {
  number: string;
  label: string;
  title: string;
  description: string;
  bullets: string[];
  previewTitle: string;
  previewMeta: string;
  previewRows: Array<{ label: string; value: string; highlight?: boolean }>;
  Icon: typeof Upload;
}

const STEPS: StepItem[] = [
  {
    number: "01",
    label: "Unggah Laporan",
    title: "Unggah laporan penjualan dari toko Anda",
    description:
      "Masukkan file CSV atau Excel dari Shopee maupun TikTok Shop. Susunan kolom yang berbeda tetap terbaca otomatis tanpa perlu merapikan file secara manual.",
    bullets: [
      "Bisa tambah foto resi atau timbangan paket (opsional)",
      "Ubah nama toko dan modal rata-rata sesuai kondisi asli",
      "Atau langsung coba dengan data contoh bawaan",
    ],
    previewTitle: "Laporan Masuk",
    previewMeta: "25 pesanan · Format dikenali",
    previewRows: [
      { label: "Sumber toko", value: "Shopee & TikTok Shop" },
      { label: "Susunan kolom", value: "Cocok otomatis" },
      { label: "Foto resi & timbangan", value: "3 foto terlampir" },
    ],
    Icon: Upload,
  },
  {
    number: "02",
    label: "Cek Otomatis",
    title: "Sistem menghitung setiap selisih sampai Rupiah bulat",
    description:
      "Tidak ada perkiraan kasar. Setiap pesanan diperiksa satu per satu terhadap diskon admin UMKM, aturan retur COD, berat pengiriman, margin produk, dan batas pajak tahunan Rp500 juta.",
    bullets: [
      "Selisih dihitung dengan angka bulat tanpa kesalahan desimal",
      "Angka pada draf surat dicocokkan ulang (selisih Rp0)",
      "Peringatan dini saat omzet mendekati batas bebas pajak",
    ],
    previewTitle: "Hasil Pengecekan",
    previewMeta: "Verifikasi · Selisih Rp0",
    previewRows: [
      { label: "Potongan admin kelebihan", value: "Terdeteksi otomatis", highlight: true },
      { label: "Ongkir & biaya retur COD", value: "Dihitung ulang" },
      { label: "Posisi batas pajak Rp500 jt", value: "96% terpakai", highlight: true },
    ],
    Icon: Calculator,
  },
  {
    number: "03",
    label: "Setujui & Unduh",
    title: "Anda tinjau, setujui, lalu unduh dokumen siap pakai",
    description:
      "Sistem tidak mengirim klaim atau mengubah harga secara diam-diam. Anda memeriksa hasil per langkah, boleh mengubah rincian bila perlu, lalu mengunduh dokumen begitu disetujui.",
    bullets: [
      "Langkah 1: Surat Klaim Marketplace (format PDF)",
      "Langkah 2: Surat Pernyataan Pajak (format PDF)",
      "Langkah 3: Daftar Harga Baru Produk (format CSV)",
    ],
    previewTitle: "Dokumen Siap Diunduh",
    previewMeta: "3 dari 3 langkah selesai",
    previewRows: [
      { label: "1. Surat Klaim Marketplace", value: "PDF siap pakai" },
      { label: "2. Surat Pernyataan Pajak", value: "PDF siap pakai" },
      { label: "3. Daftar Harga Produk Baru", value: "CSV siap unggah", highlight: true },
    ],
    Icon: FileDown,
  },
];

export function PinnedStepsSection() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const stepRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduceMotion(mq.matches);
    const onChange = (event: MediaQueryListEvent) => {
      setReduceMotion(event.matches);
    };
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !("IntersectionObserver" in window)) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible.length === 0) return;
        const idx = Number(visible[0].target.getAttribute("data-step-index"));
        if (!Number.isNaN(idx)) {
          setActiveIndex(idx);
        }
      },
      {
        rootMargin: "-30% 0px -35% 0px",
        threshold: [0.2, 0.5, 0.8],
      }
    );

    stepRefs.current.forEach((node) => {
      if (node) observer.observe(node);
    });

    return () => observer.disconnect();
  }, []);

  const currentStep = STEPS[activeIndex] ?? STEPS[0];
  const ActiveIcon = currentStep.Icon;

  return (
    <section
      id="cara-kerja"
      aria-labelledby="cara-kerja-heading"
      className="border-b border-border-soft bg-cream"
    >
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <div className="max-w-2xl space-y-3 pb-10 sm:pb-14">
          <p className="font-mono text-xs font-bold tracking-wider text-muted uppercase">
            Cara Kerja
          </p>
          <h2
            id="cara-kerja-heading"
            className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl"
          >
            Tiga langkah singkat, tanpa perlu paham istilah teknis.
          </h2>
          <p className="text-sm leading-relaxed text-muted sm:text-base">
            Gulir halaman untuk melihat alur kerja dari unggah file sampai
            dokumen siap diunduh.
          </p>
        </div>

        <div className="grid gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="hidden lg:col-span-5 lg:block">
            <div className="sticky top-28 space-y-6">
              <div className="flex items-center gap-2">
                {STEPS.map((step, idx) => {
                  const isActive = idx === activeIndex;
                  const isPast = idx < activeIndex;
                  return (
                    <button
                      key={step.number}
                      type="button"
                      onClick={() => {
                        setActiveIndex(idx);
                        stepRefs.current[idx]?.scrollIntoView({
                          behavior: reduceMotion ? "auto" : "smooth",
                          block: "center",
                        });
                      }}
                      className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal ${
                        isActive
                          ? "border-charcoal bg-charcoal text-lime"
                          : isPast
                            ? "border-charcoal/40 bg-cream-soft text-ink"
                            : "border-border-soft bg-cream text-muted hover:text-ink"
                      }`}
                    >
                      <span className="font-mono">{step.number}</span>
                      <span>{step.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="overflow-hidden rounded-3xl bg-charcoal p-7 text-white">
                <div className="mb-6 flex items-center justify-between gap-3">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-lime text-ink">
                    <ActiveIcon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="font-mono text-xs font-bold text-lime tabular-nums">
                    Langkah {activeIndex + 1} / {STEPS.length}
                  </span>
                </div>

                <AnimatePresence mode="wait" initial={false}>
                  <m.div
                    key={currentStep.number}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                    className="space-y-5"
                  >
                    <div className="space-y-1">
                      <p className="text-xl font-bold tracking-tight text-white">
                        {currentStep.previewTitle}
                      </p>
                      <p className="text-xs font-medium text-zinc-300">
                        {currentStep.previewMeta}
                      </p>
                    </div>

                    <div className="divide-y divide-white/12 border-t border-white/12">
                      {currentStep.previewRows.map((row) => (
                        <div
                          key={row.label}
                          className="flex items-center justify-between gap-4 py-3 text-sm"
                        >
                          <span className="text-zinc-300">{row.label}</span>
                          <span
                            className={`text-right font-semibold ${
                              row.highlight ? "text-lime" : "text-white"
                            }`}
                          >
                            {row.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  </m.div>
                </AnimatePresence>

                <div className="mt-6 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                  <m.div
                    animate={{ scaleX: (activeIndex + 1) / STEPS.length }}
                    transition={{ duration: 0.35, ease: EASE_OUT_EXPO }}
                    style={{ originX: 0 }}
                    className="h-full w-full rounded-full bg-lime"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="divide-y divide-border-soft lg:col-span-7">
            {STEPS.map((step, idx) => {
              const Icon = step.Icon;
              const isActive = idx === activeIndex;
              return (
                <div
                  key={step.number}
                  data-step-index={idx}
                  ref={(el) => {
                    stepRefs.current[idx] = el;
                  }}
                  className={`py-10 transition-opacity duration-200 first:pt-0 lg:min-h-[56vh] lg:py-16 ${
                    isActive ? "opacity-100" : "opacity-100 lg:opacity-65"
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-center gap-3">
                      <span
                        className={`inline-flex h-10 w-10 items-center justify-center rounded-xl font-mono text-sm font-bold ${
                          isActive
                            ? "bg-lime text-ink"
                            : "bg-cream-soft text-charcoal"
                        }`}
                      >
                        {step.number}
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wide text-charcoal uppercase">
                        <Icon className="h-4 w-4 lg:hidden" aria-hidden="true" />
                        {step.label}
                      </span>
                    </div>

                    <h3 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
                      {step.title}
                    </h3>

                    <p className="max-w-xl text-sm leading-relaxed text-muted sm:text-base">
                      {step.description}
                    </p>

                    <ul className="space-y-2.5 pt-2">
                      {step.bullets.map((bullet) => (
                        <li
                          key={bullet}
                          className="flex items-start gap-2.5 text-sm font-medium text-charcoal"
                        >
                          <CheckCircle2
                            className="mt-0.5 h-4 w-4 shrink-0 text-ink"
                            aria-hidden="true"
                          />
                          <span>{bullet}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
