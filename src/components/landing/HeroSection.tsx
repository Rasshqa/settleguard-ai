"use client";

import { useEffect, useRef, useState } from "react";
import { m, useMotionValueEvent, useScroll, useTransform } from "framer-motion";
import { Check, ShieldCheck } from "lucide-react";
import { HeroCtaGroup } from "./DemoLaunchButton";
import { HeroScene3D } from "./HeroScene3D";
import { EASE_OUT_EXPO } from "./LandingMotionProvider";

export function HeroSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const [sceneScroll, setSceneScroll] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start start", "end start"],
  });

  useMotionValueEvent(scrollYProgress, "change", (latest) => {
    setSceneScroll(latest);
  });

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

  const topReadoutY = useTransform(scrollYProgress, [0, 1], [0, -48]);
  const bottomReadoutY = useTransform(scrollYProgress, [0, 1], [0, 36]);
  const headlineY = useTransform(scrollYProgress, [0, 1], [0, -24]);

  return (
    <section
      ref={sectionRef}
      className="relative border-b border-border-soft bg-cream"
    >
      <div className="mx-auto max-w-6xl px-4 pt-12 pb-16 sm:px-6 sm:pt-16 sm:pb-24 lg:pt-20 lg:pb-28">
        <div className="grid min-w-0 items-center gap-12 lg:grid-cols-12 lg:gap-10">
          <m.div
            style={reduceMotion ? undefined : { y: headlineY }}
            className="min-w-0 space-y-7 lg:col-span-6"
          >
            <m.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, ease: EASE_OUT_EXPO }}
              className="space-y-5"
            >
              <h1 className="text-4xl leading-[1.08] font-extrabold tracking-tight text-ink sm:text-5xl lg:text-[3.4rem]">
                Cek potongan marketplace yang kelebihan,{" "}
                <span className="relative inline-block">
                  sebelum uang toko hilang.
                  <m.span
                    aria-hidden="true"
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.75, delay: 0.25, ease: EASE_OUT_EXPO }}
                    style={{ originX: 0 }}
                    className="absolute right-0 -bottom-1 left-0 -z-10 h-3 bg-lime"
                  />
                </span>
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-muted sm:text-lg">
                Unggah laporan penjualan Shopee atau TikTok Shop. Sistem
                menghitung selisih biaya admin, ongkir retur COD, batas pajak
                Rp500 juta, dan harga jual yang mulai tipis dalam hitungan
                detik.
              </p>
            </m.div>

            <m.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.14, ease: EASE_OUT_EXPO }}
            >
              <HeroCtaGroup tone="light" />
            </m.div>

            <m.ul
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5, delay: 0.26, ease: EASE_OUT_EXPO }}
              className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border-soft pt-5 text-xs font-medium text-charcoal sm:text-sm"
            >
              <li className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 shrink-0 text-ink" aria-hidden="true" />
                <span>Mendukung Shopee &amp; TikTok Shop</span>
              </li>
              <li className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 shrink-0 text-ink" aria-hidden="true" />
                <span>Hitungan tepat ke Rupiah bulat</span>
              </li>
              <li className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 shrink-0 text-ink" aria-hidden="true" />
                <span>Keputusan akhir tetap di tangan Anda</span>
              </li>
            </m.ul>
          </m.div>

          <div className="relative min-w-0 lg:col-span-6">
            <HeroScene3D scrollProgress={reduceMotion ? 0 : sceneScroll} />

            <m.div
              style={reduceMotion ? undefined : { y: topReadoutY }}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.22, ease: EASE_OUT_EXPO }}
              className="pointer-events-none mt-4 flex items-center justify-between gap-4 border-t border-charcoal/20 pt-3 lg:pointer-events-auto lg:absolute lg:top-6 lg:left-0 lg:mt-0 lg:w-64 lg:flex-col lg:items-start lg:gap-1.5 lg:rounded-2xl lg:border lg:border-border-soft lg:bg-cream/95 lg:p-4 lg:backdrop-blur-sm"
            >
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-charcoal uppercase">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Verifikasi Angka
              </span>
              <span className="font-mono text-sm font-bold text-ink tabular-nums">
                Selisih Rp0
              </span>
              <span className="hidden text-xs text-muted lg:block">
                Semua angka surat dicocokkan ulang dengan hitungan asli.
              </span>
            </m.div>

            <m.div
              style={reduceMotion ? undefined : { y: bottomReadoutY }}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.34, ease: EASE_OUT_EXPO }}
              className="mt-4 space-y-2 border-t border-charcoal/20 pt-3 lg:absolute lg:right-0 lg:bottom-14 lg:mt-0 lg:w-72 lg:rounded-2xl lg:border-0 lg:bg-charcoal lg:p-4 lg:text-white"
            >
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-semibold text-charcoal lg:text-zinc-300">
                  Pantauan Batas Pajak
                </span>
                <span className="font-mono font-bold text-ink tabular-nums lg:text-lime">
                  96%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-cream-soft lg:bg-white/15">
                <m.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 0.96 }}
                  transition={{ duration: 0.9, delay: 0.4, ease: EASE_OUT_EXPO }}
                  style={{ originX: 0 }}
                  className="h-full w-full rounded-full bg-charcoal lg:bg-lime"
                />
              </div>
              <p className="font-mono text-[11px] text-muted tabular-nums lg:text-zinc-300">
                Rp480.000.000 / Rp500.000.000 (contoh data)
              </p>
            </m.div>
          </div>
        </div>
      </div>
    </section>
  );
}
