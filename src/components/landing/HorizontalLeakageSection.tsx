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
    title: "Selisih biaya admin",
    summary: "Lihat pesanan yang potongannya melebihi tarif simulasi. Bandingkan dengan ketentuan yang berlaku di tokomu sebelum mengajukan klaim.",
    exampleLabel: "Simulasi pesanan Rp2 juta",
    exampleValue: "Rp160.000 vs Rp80.000",
    surface: "cream",
  },
  {
    index: "02",
    tag: "Pesanan COD",
    title: "Biaya saat pesanan kembali",
    summary: "Periksa ongkir dan biaya admin yang masih muncul setelah pembeli mengembalikan pesanan. Cocokkan dengan alasan retur dan kebijakan toko.",
    exampleLabel: "Asumsi demo retur COD",
    exampleValue: "Admin dan ongkir Rp0",
    surface: "charcoal",
  },
  {
    index: "03",
    tag: "Pengiriman",
    title: "Berat paket berbeda",
    summary: "Bandingkan berat yang ditagihkan kurir dengan bukti timbangan. Buka foto resi untuk memastikan nomor paketnya cocok.",
    exampleLabel: "Bukti untuk ditinjau",
    exampleValue: "Foto resi dan timbangan",
    surface: "lime",
  },
  {
    index: "04",
    tag: "Harga & Pajak",
    title: "Margin di bawah target",
    summary: "Lihat produk yang marginnya menipis setelah biaya dan ongkir. Bandingkan harga sekarang dengan usulan harga untuk mencapai target simulasi.",
    exampleLabel: "Target margin contoh",
    exampleValue: "15% per produk",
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

function ExampleSlide({ slide, className }: { slide: LeakageSlide; className: string }) {
  const cls = slideSurfaceClasses(slide.surface);
  return (
    <article
      className={`flex flex-col justify-between rounded-3xl border p-6 sm:p-7 ${className} ${cls.panel}`}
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
        <h3 className="text-2xl font-extrabold tracking-tight xl:text-3xl">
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
        <p className={`mt-1 font-mono text-base font-bold xl:text-lg ${cls.metricValue}`}>
          {slide.exampleValue}
        </p>
      </div>
    </article>
  );
}

export function HorizontalLeakageSection() {
  const runwayRef = useRef<HTMLDivElement>(null);
  const mobileTrackRef = useRef<HTMLDivElement>(null);
  const [activeSlide, setActiveSlide] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [distance, setDistance] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || reduceMotion || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      setDistance(Math.max(0, track.scrollWidth - track.clientWidth));
    });
    observer.observe(track);
    return () => observer.disconnect();
  }, [reduceMotion]);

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
    offset: ["start 80px", "end end"],
  });

  const trackX = useTransform(scrollYProgress, [0, 1], [0, -distance]);
  const progressScale = useTransform(scrollYProgress, [0, 1], [0.25, 1]);

  useMotionValueEvent(scrollYProgress, "change", (latest) => {
    if (window.innerWidth < 1024 || reduceMotion) return;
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
        inline: "center",
        block: "nearest",
      });
      return;
    }

    if (runwayRef.current && !reduceMotion) {
      const rect = runwayRef.current.getBoundingClientRect();
      const top = rect.top + window.scrollY - 80;
      const scrollable = Math.max(1, runwayRef.current.offsetHeight - window.innerHeight + 80);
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
        className={reduceMotion ? "py-16 sm:py-24" : "py-16 lg:h-[190vh] lg:py-0"}
      >
        <div
          className={
            reduceMotion
              ? "mx-auto max-w-[1248px] px-5 sm:px-8"
              : "lg:sticky lg:top-20 lg:flex lg:min-h-[calc(100svh-5rem)] lg:flex-col lg:py-10 lg:justify-center lg:overflow-hidden"
          }
        >
          <div className="mx-auto w-full max-w-[1248px] px-5 sm:px-8">
            <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end lg:mb-10">
              <div className="max-w-xl space-y-2">
                <p className="font-mono text-xs font-bold tracking-wider text-muted uppercase">
                  Yang Dicek Otomatis
                </p>
                <h2
                  id="kebocoran-heading"
                  className="text-3xl font-extrabold tracking-tight text-ink sm:text-5xl"
                >
                  Di mana selisihnya?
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
                <span aria-live="polite" className="min-w-[3.5rem] text-center font-mono text-xs font-bold text-charcoal tabular-nums">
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
            onScroll={event => {
              const track = event.currentTarget;
              const max = track.scrollWidth - track.clientWidth;
              if (max > 0) {
                setActiveSlide(Math.round((track.scrollLeft / max) * (SLIDES.length - 1)));
              }
            }}
            className="flex snap-x snap-mandatory gap-5 overflow-x-auto px-5 pb-4 sm:px-8 lg:hidden"
          >
            {SLIDES.map(slide => (
              <ExampleSlide
                key={slide.index}
                slide={slide}
                className="w-[82vw] max-w-md min-h-[300px] shrink-0 snap-center"
              />
            ))}
          </div>

          {!reduceMotion && (
            <div className="hidden overflow-hidden lg:block">
              <div className="mx-auto max-w-[1248px] px-8">
                <m.div ref={trackRef} style={{ x: trackX }} className="flex w-full gap-6">
                  {SLIDES.map(slide => (
                    <ExampleSlide
                      key={slide.index}
                      slide={slide}
                      className="min-h-[355px] w-[405px] shrink-0 xl:w-[440px]"
                    />
                  ))}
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
            <div className="mx-auto mt-4 hidden max-w-[1248px] grid-cols-2 gap-6 px-8 lg:grid">
              {SLIDES.map(slide => (
                <ExampleSlide key={slide.index} slide={slide} className="min-h-[256px]" />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
