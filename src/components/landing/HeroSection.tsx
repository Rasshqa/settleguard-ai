"use client";

import { m } from "framer-motion";
import {
  CheckCircle2,
  FileText,
  Scale,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { HeroCtaGroup } from "./DemoLaunchButton";

const springTransition = {
  type: "spring" as const,
  stiffness: 180,
  damping: 22,
};

export function HeroSection() {
  return (
    <section className="relative overflow-x-clip bg-cream pt-10 pb-16 sm:pt-14 sm:pb-24 lg:pt-20 lg:pb-28">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-45"
        style={{
          backgroundImage:
            "radial-gradient(#D5CFC0 1px, transparent 1px)",
          backgroundSize: "24px 24px",
        }}
      />

      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-10">
          {/* Left Copy Column */}
          <m.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={springTransition}
            className="min-w-0 lg:col-span-7"
          >
            <div className="mb-5 inline-flex flex-wrap items-center gap-2 rounded-full border border-border-soft bg-white px-3.5 py-1.5 text-xs font-semibold text-charcoal shadow-2xs">
              <span className="h-2 w-2 rounded-full bg-emerald-600" aria-hidden="true" />
              <span>Tech League 2026 • Tanpa Login</span>
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight leading-[1.12] text-ink sm:text-5xl lg:text-[3.4rem]">
              Hentikan Kebocoran{" "}
              <span className="relative inline-block">
                <span className="relative z-10">Settlement</span>
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-1 z-0 h-3 rounded-full bg-lime/90 sm:h-3.5"
                />
              </span>{" "}
              Shopee &amp; TikTok Shop Tanpa Salah Hitung Rupiah.
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-zinc-700 sm:text-lg">
              Agen audit finansial untuk seller UMKM Indonesia. Memeriksa diskon
              admin <strong>Permen UMKM 3/2026</strong>, potongan{" "}
              <strong>Retur COD</strong>, forensik berat ongkir, dan batas PPh 22{" "}
              <strong>PMK 37/2025</strong> — dengan verifikasi{" "}
              <em>Neuro-Symbolic Verifier</em> selisih Rp0 serta kendali penuh{" "}
              <em>Human-in-the-Loop</em>.
            </p>

            <div className="mt-8">
              <HeroCtaGroup tone="light" showTertiary />
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border-soft pt-5 text-xs font-medium text-zinc-600">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                100% Data Sintetis
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                Integer Rupiah &amp; Basis Points
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                Isolasi per <em>Settlement Batch</em>
              </span>
            </div>
          </m.div>

          {/* Right Metric Preview Stack */}
          <div className="min-w-0 lg:col-span-5">
            <div className="relative mx-auto max-w-md space-y-3.5">
              {/* Transparent Synthetic Label */}
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600">
                  Contoh Simulasi Sintetis
                </span>
                <span className="rounded-full bg-cream-soft border border-border-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-charcoal">
                  Kopi Nusantara Sintetis
                </span>
              </div>

              {/* Primary Card: Tax Threshold Radar */}
              <m.div
                initial={{ opacity: 0, y: 24, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ ...springTransition, delay: 0.08 }}
                whileHover={{ y: -3 }}
                className="rounded-3xl border border-charcoal-deep bg-charcoal p-6 text-white shadow-lg"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-zinc-300">
                      <em>Tax Threshold Radar</em> • PMK 37/2025
                    </p>
                    <p className="mt-1 font-mono text-2xl font-bold tracking-tight text-white tabular-nums sm:text-3xl">
                      Rp480.000.000
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center rounded-full bg-amber-300 px-2.5 py-1 font-mono text-[11px] font-bold text-ink">
                    96% Batas
                  </span>
                </div>

                <div className="mt-4">
                  <div className="flex items-center justify-between text-[11px] font-mono text-zinc-300">
                    <span>Rp0</span>
                    <span>Rp400jt</span>
                    <span className="text-lime">Rp500jt</span>
                  </div>
                  <div
                    className="mt-1.5 h-3 w-full overflow-hidden rounded-full bg-white/10"
                    role="img"
                    aria-label="Progres omzet tahunan sintetis 480 juta dari batas 500 juta rupiah atau 96 persen"
                  >
                    <div className="h-full w-[96%] rounded-full bg-gradient-to-r from-emerald-400 via-lime to-amber-400" />
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-white/10 pt-3.5 text-xs">
                  <div className="rounded-2xl bg-white/5 px-3 py-2">
                    <p className="text-zinc-300">YTD Sebelumnya</p>
                    <p className="mt-0.5 font-mono font-semibold text-white tabular-nums">
                      Rp442.000.000
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white/5 px-3 py-2">
                    <p className="text-zinc-300">Batch Demo (25 order)</p>
                    <p className="mt-0.5 font-mono font-semibold text-lime tabular-nums">
                      +Rp38.000.000
                    </p>
                  </div>
                </div>
              </m.div>

              {/* Floating Dual Sub-cards */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <m.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...springTransition, delay: 0.16 }}
                  whileHover={{ y: -3 }}
                  className="rounded-3xl border border-border-soft bg-white p-4 shadow-sm"
                >
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-800">
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="text-xs font-semibold text-zinc-600">
                      Verifier
                    </span>
                  </div>
                  <p className="mt-2.5 font-mono text-xl font-bold text-ink tabular-nums">
                    Rp0 Diff
                  </p>
                  <p className="mt-1 text-xs leading-snug text-zinc-600">
                    2 lapis cek angka vs narasi sebelum ke manusia.
                  </p>
                </m.div>

                <m.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...springTransition, delay: 0.24 }}
                  whileHover={{ y: -3 }}
                  className="rounded-3xl border border-charcoal/10 bg-lime p-4 shadow-sm"
                >
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-charcoal text-lime">
                      <Scale className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="text-xs font-bold text-ink">
                      3 Gerbang HITL
                    </span>
                  </div>
                  <div className="mt-2.5 space-y-1 text-xs font-semibold text-ink">
                    <div className="flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Dispute &amp; Tax PDF</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <TrendingUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>SKU Price CSV</span>
                    </div>
                  </div>
                  <p className="mt-1.5 font-mono text-[11px] font-semibold text-charcoal">
                    Approve • Edit • Reject
                  </p>
                </m.div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
