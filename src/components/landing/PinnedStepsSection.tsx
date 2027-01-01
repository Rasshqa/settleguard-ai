"use client";

import { HeroScene3D } from "./HeroScene3D";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, m, useScroll, useMotionValueEvent } from "framer-motion";
import { Box, List, Calculator, CheckCircle2, FileDown, FileSpreadsheet } from "lucide-react";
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
  Icon: typeof FileSpreadsheet;
}

const STEPS: StepItem[] = [
  {
    number: "01",
    label: "Pilih data",
    title: "Mulai dari laporan contoh",
    description:
      "Gunakan 25 pesanan simulasi untuk melihat potongan tiap toko. Pilih variasi kolom di ruang kerja untuk mencoba format laporan lain.",
    bullets: [
      "Pakai data yang sudah tersedia tanpa mendaftar",
      "Lihat contoh resi dan foto timbangan",
    ],
    previewTitle: "Laporan penjualan",
    previewMeta: "Contoh simulasi",
    previewRows: [
      { label: "Marketplace", value: "Shopee & TikTok Shop" },
      { label: "Susunan kolom", value: "Cocok otomatis" },
      { label: "Bukti pengiriman", value: "3 foto contoh" },
    ],
    Icon: FileSpreadsheet,
  },
  {
    number: "02",
    label: "Cek selisih",
    title: "Telusuri selisih per pesanan",
    description:
      "Setiap potongan dibandingkan dengan tarif simulasi. Buka detail pesanan untuk menelusuri asal selisih dan melihat bukti yang tersedia.",
    bullets: [
      "Cek biaya admin, retur COD, dan ongkir",
      "Lihat produk yang marginnya di bawah target",
      "Pantau omzet kumulatif dalam simulasi pajak",
    ],
    previewTitle: "Contoh perhitungan",
    previewMeta: "Contoh simulasi",
    previewRows: [
      { label: "Potongan admin kelebihan", value: "Terdeteksi otomatis", highlight: true },
      { label: "Ongkir & biaya retur COD", value: "Dihitung ulang" },
      { label: "Pantauan omzet", value: "Simulasi tahunan", highlight: true },
    ],
    Icon: Calculator,
  },
  {
    number: "03",
    label: "Tinjau",
    title: "Tinjau draf sebelum mengunduh",
    description:
      "Periksa angka dan bukti, lalu setujui, edit, atau tolak usulan. Kamu yang menentukan apakah dokumen akan digunakan.",
    bullets: [
      "Unduh draf klaim dan simulasi pajak dalam format PDF",
      "Simpan usulan harga produk dalam format CSV",
    ],
    previewTitle: "Dokumen Siap Diunduh",
    previewMeta: "3 dari 3 langkah selesai",
    previewRows: [
      { label: "1. Surat Klaim Marketplace", value: "PDF siap pakai" },
      { label: "2. Surat Pernyataan Pajak", value: "PDF siap pakai" },
      { label: "3. Usulan harga produk", value: "CSV siap unggah", highlight: true },
    ],
    Icon: FileDown,
  },
];

export function PinnedStepsSection() {
  const [showScene, setShowScene] = useState(false);
  const [progress, setProgress] = useState(0);
  const section = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: section, offset: ["start end", "end start"] });
  useMotionValueEvent(scrollYProgress, "change", latest => {
    if (showScene) setProgress(latest);
  });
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
    if (!window.matchMedia("(min-width: 64rem)").matches || !("IntersectionObserver" in window)) {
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
      ref={section}
      aria-labelledby="cara-kerja-heading"
      className="border-b border-border-soft bg-cream"
    >
      <div className="mx-auto max-w-[1248px] px-5 py-16 sm:px-8 sm:py-20">
        <div className="max-w-2xl space-y-3 pb-9 sm:pb-11">
          <p className="font-mono text-xs font-bold tracking-wider text-muted uppercase">
            Cara kerja
          </p>
          <h2
            id="cara-kerja-heading"
            className="text-3xl font-extrabold tracking-tight text-ink sm:text-5xl"
          >
            Dari laporan ke bukti klaim.
          </h2>
          <p className="text-sm leading-relaxed text-muted sm:text-base">
            Ikuti tiga langkah ini untuk melihat bagaimana data contoh diperiksa.
          </p>
        </div>

        <div className="grid gap-8 lg:grid-cols-12 lg:gap-14">
          <div className="min-w-0 lg:col-span-6">
            <div className="space-y-3 lg:sticky lg:top-24">
              <div className="flex flex-wrap items-center gap-2">
                {STEPS.map((step, idx) => {
                  const isActive = idx === activeIndex;
                  const isPast = idx < activeIndex;
                  return (
                    <button
                      key={step.number}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => {
                        setActiveIndex(idx);
                        setShowScene(false);
                        if (window.matchMedia("(min-width: 64rem)").matches) {
                          stepRefs.current[idx]?.scrollIntoView({
                            behavior: reduceMotion ? "auto" : "smooth",
                            block: "center",
                          });
                        }
                      }}
                      className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-2.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal ${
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

              {showScene ? (
                <div className="rounded-3xl border border-border-soft bg-cream-soft">
                  <HeroScene3D scrollProgress={progress} />
                </div>
              ) : (
                <div className="overflow-hidden rounded-3xl bg-charcoal p-5 text-white sm:p-7">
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
              )}
              <button
                type="button"
                className="inline-flex min-h-11 items-center gap-2 text-sm font-bold underline-offset-4 hover:underline"
                aria-pressed={showScene}
                onClick={() => {
                  setProgress(scrollYProgress.get());
                  setShowScene(!showScene);
                }}
              >
                {showScene ? <List size={18} aria-hidden /> : <Box size={18} aria-hidden />}
                {showScene ? "Kembali ke ringkasan" : reduceMotion ? "Lihat ilustrasi pemindaian" : "Lihat animasi pemindaian 3D"}
              </button>
            </div>
          </div>

          <div className="divide-y divide-border-soft lg:col-span-6">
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
                  className={`py-10 transition-opacity duration-200 first:pt-0 lg:min-h-[34vh] lg:py-12 ${
                    isActive ? "opacity-100" : "opacity-100 lg:opacity-80"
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
