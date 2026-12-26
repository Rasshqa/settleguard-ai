"use client";

import { useEffect, useRef, useState } from "react";
import { m, useMotionValueEvent, useScroll, useTransform } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface LeakageSlide {
  index: string;
  tag: string;
  title: string;
  summary: string;
  exampleLabel: string;
  exampleValue: string;
  surface: "cream" | "charcoal" | "lime";
}

const SLIDES: LeakageSlide[] = [
  {
    index: "01",
    tag: "Biaya Admin",
    title: "Potongan admin kelebihan",
    summary:
      "Diskon biaya admin khusus UMKM 50% sering tidak aktif pada sebagian pesanan. Akibatnya saldo yang cair lebih kecil dari seharusnya.",
    exampleLabel: "Contoh aturan",
    exampleValue: "8% seharusnya 4%",
    surface: "cream",
  },
  {
    index: "02",
    tag: "Pesanan COD",
    title: "Ongkir dan biaya retur COD",
    summary:
      "Ketika pesanan COD ditolak atau dikembalikan pembeli, biaya admin dan ongkir tidak seharusnya tetap memotong saldo toko Anda.",
    exampleLabel: "Yang seharusnya dipotong",
    exampleValue: "Rp0 biaya admin & ongkir",
    surface: "charcoal",
  },
  {
    index: "03",
    tag: "Pengiriman",
    title: "Selisih berat tagihan kurir",
    summary:
      "Berat yang tercatat di tagihan terkadang lebih tinggi dari berat asli paket. Foto resi dan timbangan membantu menyiapkan bukti klaim.",
    exampleLabel: "Sumber bukti",
    exampleValue: "Cocokkan foto resi & tarif",
    surface: "lime",
  },
  {
    index: "04",
    tag: "Harga & Pajak",
    title: "Margin tipis dan batas pajak Rp500 juta",
    summary:
      "Produk yang untungnya di bawah 15% langsung diberi saran harga baru, sementara omzet tahunan dipantau sebelum melewati batas bebas pajak.",
    exampleLabel: "Batas pantauan",
    exampleValue: "Rp500.000.000 / tahun",
    surface: "cream",
  },
];

function slideSurfaceClasses(surface: LeakageSlide["surface"]) {
  switch (surface) {
    case "charcoal":
      return {
        panel: "bg-charcoal text-white border-charcoal",
        tag: "text-lime",
        body: "text-zinc-300",
        divider: "border-white/15",
        metricLabel: "text-zinc-300",
        metricValue: "text-lime",
      };
    case "lime":
      return {
        panel: "bg-lime text-ink border-charcoal/20",
        tag: "text-charcoal",
        body: "text-charcoal",
        divider: "border-charcoal/20",
        metricLabel: "text-charcoal",
        metricValue: "text-ink",
      };
    default:
      return {
        panel: "bg-white text-ink border-border-soft",
        tag: "text-muted",
        body: "text-muted",
        divider: "border-border-soft",
        metricLabel: "text-muted",
        metricValue: "text-ink",
      };
  }
}

export function HorizontalLeakageSection() {
  const runwayRef = useRef<HTMLDivElement>(null);
  const mobileTrackRef = useRef<HTMLDivElement>(null);
  const [activeSlide, setActiveSlide] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);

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

  const { scrollYProgress } = useScroll({
    target: runwayRef,
    offset: ["start start", "end end"],
  });

  const trackX = useTransform(scrollYProgress, [0, 1], ["0%", "-64%"]);
  const progressScale = useTransform(scrollYProgress, [0, 1], [0.25, 1]);

  useMotionValueEvent(scrollYProgress, "change", (latest) => {
    const idx = Math.min(SLIDES.length - 1, Math.floor(latest * SLIDES.length));
    setActiveSlide(idx);
  });

  function jumpToSlide(targetIdx: number) {
    const clamped = Math.max(0, Math.min(SLIDES.length - 1, targetIdx));
    setActiveSlide(clamped);

    if (mobileTrackRef.current && window.innerWidth < 1024) {
      const child = mobileTrackRef.current.children[clamped] as HTMLElement | undefined;
      child?.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        inline: "start",
        block: "nearest",
      });
      return;
    }

    if (runwayRef.current && !reduceMotion) {
      const rect = runwayRef.current.getBoundingClientRect();
      const top = rect.top + window.scrollY;
      const scrollable = Math.max(1, runwayRef.current.offsetHeight - window.innerHeight);
      const targetScroll = top + (clamped / (SLIDES.length - 1)) * scrollable;
      window.scrollTo({
        top: targetScroll,
        behavior: reduceMotion ? "auto" : "smooth",
      });
    }
  }

  return (
    <section
      id="kebocoran-umum"
      aria-labelledby="kebocoran-heading"
      className="border-b border-border-soft bg-cream-soft"
    >
      <div
        ref={runwayRef}
        className={reduceMotion ? "py-16 sm:py-24" : "py-16 lg:h-[220vh] lg:py-0"}
      >
        <div
          className={
            reduceMotion
              ? "mx-auto max-w-6xl px-4 sm:px-6"
              : "lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:justify-center lg:overflow-hidden"
          }
        >
          <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
            <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end lg:mb-10">
              <div className="max-w-xl space-y-2">
                <p className="font-mono text-xs font-bold tracking-wider text-muted uppercase">
                  Yang Dicek Otomatis
                </p>
                <h2
                  id="kebocoran-heading"
                  className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl"
                >
                  4 kebocoran yang sering tidak terasa di saldo toko.
                </h2>
              </div>

              <div
                className={`flex items-center gap-2 ${
                  reduceMotion ? "lg:hidden" : ""
                }`}
              >
                <button
                  type="button"
                  onClick={() => jumpToSlide(activeSlide - 1)}
                  disabled={activeSlide === 0}
                  aria-label="Geser ke kartu sebelumnya"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-charcoal/25 bg-cream text-charcoal transition-colors hover:bg-white disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
                >
                  <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                </button>
                <span className="min-w-[3.5rem] text-center font-mono text-xs font-bold text-charcoal tabular-nums">
                  {activeSlide + 1} / {SLIDES.length}
                </span>
                <button
                  type="button"
                  onClick={() => jumpToSlide(activeSlide + 1)}
                  disabled={activeSlide === SLIDES.length - 1}
                  aria-label="Geser ke kartu berikutnya"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-charcoal/25 bg-cream text-charcoal transition-colors hover:bg-white disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
                >
                  <ChevronRight className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          <div
            ref={mobileTrackRef}
            className={`flex gap-5 overflow-x-auto px-4 pb-4 snap-x snap-mandatory sm:px-6 lg:hidden ${
              reduceMotion ? "lg:grid lg:grid-cols-2 lg:overflow-visible" : ""
            }`}
          >
            {SLIDES.map((slide) => {
              const cls = slideSurfaceClasses(slide.surface);
              return (
                <article
                  key={slide.index}
                  className={`flex min-h-[300px] w-[85vw] max-w-md shrink-0 snap-start flex-col justify-between rounded-3xl border p-7 ${cls.panel}`}
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className={`font-mono text-xs font-bold ${cls.tag}`}>
                        {slide.index}
                      </span>
                      <span className={`text-xs font-semibold ${cls.tag}`}>
                        {slide.tag}
                      </span>
                    </div>
                    <h3 className="text-2xl font-extrabold tracking-tight">
                      {slide.title}
                    </h3>
                    <p className={`text-sm leading-relaxed ${cls.body}`}>
                      {slide.summary}
                    </p>
                  </div>

                  <div className={`mt-6 border-t pt-4 ${cls.divider}`}>
                    <p className={`text-xs font-medium ${cls.metricLabel}`}>
                      {slide.exampleLabel}
                    </p>
                    <p className={`mt-1 font-mono text-base font-bold ${cls.metricValue}`}>
                      {slide.exampleValue}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>

          {!reduceMotion && (
            <div className="hidden overflow-hidden lg:block">
              <div className="mx-auto max-w-6xl px-6">
                <m.div style={{ x: trackX }} className="flex w-[195%] gap-6">
                  {SLIDES.map((slide) => {
                    const cls = slideSurfaceClasses(slide.surface);
                    return (
                      <article
                        key={slide.index}
                        className={`flex min-h-[360px] w-[420px] shrink-0 flex-col justify-between rounded-3xl border p-8 xl:w-[460px] ${cls.panel}`}
                      >
                        <div className="space-y-5">
                          <div className="flex items-center justify-between gap-3">
                            <span className={`font-mono text-xs font-bold ${cls.tag}`}>
                              {slide.index}
                            </span>
                            <span className={`text-xs font-bold uppercase tracking-wide ${cls.tag}`}>
                              {slide.tag}
                            </span>
                          </div>
                          <h3 className="text-3xl leading-tight font-extrabold tracking-tight">
                            {slide.title}
                          </h3>
                          <p className={`text-sm leading-relaxed ${cls.body}`}>
                            {slide.summary}
                          </p>
                        </div>

                        <div className={`mt-8 border-t pt-5 ${cls.divider}`}>
                          <p className={`text-xs font-medium ${cls.metricLabel}`}>
                            {slide.exampleLabel}
                          </p>
                          <p className={`mt-1 font-mono text-lg font-bold ${cls.metricValue}`}>
                            {slide.exampleValue}
                          </p>
                        </div>
                      </article>
                    );
                  })}
                </m.div>

                <div className="mt-8 h-1.5 w-full overflow-hidden rounded-full bg-charcoal/12">
                  <m.div
                    style={{ scaleX: progressScale, originX: 0 }}
                    className="h-full w-full rounded-full bg-charcoal"
                  />
                </div>
              </div>
            </div>
          )}

          {reduceMotion && (
            <div className="mx-auto mt-4 hidden max-w-6xl grid-cols-2 gap-6 px-6 lg:grid">
              {SLIDES.map((slide) => {
                const cls = slideSurfaceClasses(slide.surface);
                return (
                  <article
                    key={slide.index}
                    className={`flex min-h-[260px] flex-col justify-between rounded-3xl border p-7 ${cls.panel}`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className={`font-mono text-xs font-bold ${cls.tag}`}>
                          {slide.index}
                        </span>
                        <span className={`text-xs font-bold uppercase tracking-wide ${cls.tag}`}>
                          {slide.tag}
                        </span>
                      </div>
                      <h3 className="text-2xl font-extrabold tracking-tight">
                        {slide.title}
                      </h3>
                      <p className={`text-sm leading-relaxed ${cls.body}`}>
                        {slide.summary}
                      </p>
                    </div>
                    <div className={`mt-6 border-t pt-4 ${cls.divider}`}>
                      <p className={`text-xs font-medium ${cls.metricLabel}`}>
                        {slide.exampleLabel}
                      </p>
                      <p className={`mt-1 font-mono text-base font-bold ${cls.metricValue}`}>
                        {slide.exampleValue}
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
