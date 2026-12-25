"use client";

import { m } from "framer-motion";
import {
  Cpu,
  FileCode2,
  GitBranch,
  Link2,
  Lock,
  ShieldCheck,
  Timer,
} from "lucide-react";

export function MoatsBentoSection() {
  return (
    <section
      id="keunggulan-teknis"
      className="scroll-mt-20 bg-charcoal py-16 text-white sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <m.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ type: "spring", stiffness: 180, damping: 24 }}
          className="max-w-3xl"
        >
          <span className="inline-flex items-center rounded-full border border-lime/40 bg-lime/10 px-3.5 py-1 font-mono text-xs font-semibold text-lime">
            ARSITEKTUR &amp; TECHNICAL MOATS
          </span>
          <h2 className="mt-4 text-3xl font-extrabold tracking-tight leading-tight text-white sm:text-4xl lg:text-5xl">
            Bukan Pembungkus Chatbot. Rekayasa Audit Deterministik.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-zinc-300 sm:text-lg">
            Tiga lapisan pertahanan teknis memastikan SettleGuard AI tetap
            cepat, bebas halusinasi angka Rupiah, dan tahan uji integritas pada
            demo publik tanpa login.
          </p>
        </m.div>

        {/* Primary Bento Grid */}
        <div className="mt-12 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Moat #1: Adaptive Schema-Drift Normalizer */}
          <m.article
            initial={{ opacity: 0, y: 22 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ type: "spring", stiffness: 170, damping: 22 }}
            className="min-w-0 rounded-3xl border border-white/10 bg-charcoal-deep p-6 sm:p-8 lg:col-span-7"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 font-mono text-xs font-semibold text-lime">
                <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                MOAT #1
              </span>
              <span className="font-mono text-xs text-zinc-400">
                SHA-256 header_hash
              </span>
            </div>

            <h3 className="mt-5 text-2xl font-extrabold tracking-tight text-white">
              Adaptive <em>Schema-Drift</em> Normalizer
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-zinc-300 sm:text-base">
              Saat marketplace mengubah nama kolom CSV/Excel, agen menghitung
              sidik jari SHA-256 dari daftar header. Format lama langsung{" "}
              <strong className="text-white">Cache Hit (0 token LLM)</strong>;
              format baru dipetakan sekali ke <em>Schema Mapping</em> lalu
              diingat permanen di Neon PostgreSQL.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/30 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-emerald-300">
                    CACHE HIT
                  </span>
                  <span className="rounded-full bg-emerald-400/20 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-200">
                    0 Token LLM
                  </span>
                </div>
                <p className="mt-2 break-all font-mono text-[11px] text-zinc-300">
                  hash: be9337fd...03cc9
                </p>
                <p className="mt-1.5 text-xs text-zinc-300">
                  Header kanonis dikenali langsung tanpa memanggil AI.
                </p>
              </div>

              <div className="rounded-2xl border border-lime/35 bg-lime/10 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-lime">
                    SCHEMA DRIFT
                  </span>
                  <span className="rounded-full bg-lime/20 px-2 py-0.5 font-mono text-[11px] font-semibold text-lime">
                    1× Inferensi
                  </span>
                </div>
                <p className="mt-2 font-mono text-[11px] text-zinc-200">
                  &ldquo;ID Orderan&rdquo; → order_id
                  <br />
                  &ldquo;Omzet Bruto&rdquo; → gross_revenue_idr
                </p>
              </div>
            </div>
          </m.article>

          {/* Moat #2: Two-Layer Neuro-Symbolic Verifier */}
          <m.article
            initial={{ opacity: 0, y: 22 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{
              type: "spring",
              stiffness: 170,
              damping: 22,
              delay: 0.08,
            }}
            className="flex min-w-0 flex-col justify-between rounded-3xl border border-lime/30 bg-lime p-6 text-ink sm:p-8 lg:col-span-5"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 rounded-full bg-charcoal px-3 py-1 font-mono text-xs font-semibold text-lime">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  MOAT #2
                </span>
                <span className="font-mono text-xs font-bold text-charcoal">
                  Toleransi Rp0
                </span>
              </div>

              <h3 className="mt-5 text-2xl font-extrabold tracking-tight text-ink">
                Two-Layer <em>Neuro-Symbolic Verifier</em>
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-charcoal">
                Semua nominal memakai <strong>integer Rupiah</strong> dan{" "}
                <strong>basis points</strong> (tanpa <em>floating point</em>).
                Draf narasi wajib lolos dua lapis validasi sebelum masuk ke{" "}
                <em>HITL Gate</em>.
              </p>
            </div>

            <div className="mt-6 space-y-2.5">
              <div className="rounded-2xl border border-charcoal/15 bg-white p-3.5 text-xs">
                <p className="font-mono font-bold text-ink">
                  Lapis 1 • Structured Numbers
                </p>
                <p className="mt-1 text-zinc-700">
                  Wajib identik Rp0 terhadap <em>Deterministic Summary</em>.
                </p>
              </div>
              <div className="rounded-2xl border border-charcoal/15 bg-white p-3.5 text-xs">
                <p className="font-mono font-bold text-ink">
                  Lapis 2 • Literal Mata Uang Narasi
                </p>
                <p className="mt-1 text-zinc-700">
                  Setiap teks{" "}
                  <span className="font-mono font-semibold">Rp...</span> wajib
                  ada di whitelist. Angka regulasi seperti{" "}
                  <span className="font-mono font-semibold">3/2026</span>,{" "}
                  <span className="font-mono font-semibold">37/2025</span>, dan{" "}
                  <span className="font-mono font-semibold">50%</span> tidak
                  memicu <em>false positive</em>.
                </p>
              </div>
              <p className="pt-1 font-mono text-[11px] font-semibold text-charcoal">
                Retry maks. 2× → otomatis fallback ke template deterministik.
              </p>
            </div>
          </m.article>

          {/* Moat #3: Per-Batch SHA-256 Audit Chain */}
          <m.article
            initial={{ opacity: 0, y: 22 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{
              type: "spring",
              stiffness: 170,
              damping: 22,
              delay: 0.12,
            }}
            className="min-w-0 rounded-3xl border border-white/10 bg-charcoal-deep p-6 sm:p-8 lg:col-span-12"
          >
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-6">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 font-mono text-xs font-semibold text-lime">
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                    MOAT #3
                  </span>
                  <span className="font-mono text-xs text-zinc-400">
                    Tamper-Evident • FOR UPDATE
                  </span>
                </div>
                <h3 className="mt-4 text-2xl font-extrabold tracking-tight text-white">
                  Per-Batch SHA-256 <em>Audit Chain</em>
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-zinc-300 sm:text-base">
                  Setiap eksekusi tool, fallback tarif, dan keputusan manusia
                  dirantai berurutan mulai dari{" "}
                  <span className="font-mono text-xs text-lime">GENESIS</span>{" "}
                  dengan penguncian baris PostgreSQL (
                  <span className="font-mono text-xs text-zinc-200">
                    FOR UPDATE
                  </span>
                  ) khusus per <em>Settlement Batch</em>. Mutasi satu karakter
                  saja langsung terdeteksi saat verifikasi integritas, sementara
                  kunci idempotensi mencegah eksekusi ganda pada klik berulang.
                </p>
              </div>

              <div className="min-w-0 lg:col-span-6">
                <div className="overflow-x-auto rounded-2xl border border-white/10 bg-black/40 p-4 font-mono text-xs leading-relaxed">
                  <div className="space-y-2 min-w-[260px]">
                    <div className="flex items-center justify-between gap-3 rounded-xl bg-white/5 px-3 py-2">
                      <span className="text-lime font-semibold">
                        #1 INGEST_COMPLETE
                      </span>
                      <span className="text-zinc-400">prev: GENESIS</span>
                    </div>
                    <div className="flex items-center justify-between gap-3 rounded-xl bg-white/5 px-3 py-2">
                      <span className="text-emerald-300 font-semibold">
                        #2 VERIFIER_PASS
                      </span>
                      <span className="text-zinc-400">prev: 9a4f...2c1e</span>
                    </div>
                    <div className="flex items-center justify-between gap-3 rounded-xl bg-white/5 px-3 py-2">
                      <span className="text-amber-300 font-semibold">
                        #3 HITL_EDITED
                      </span>
                      <span className="text-zinc-400">prev: 4b81...f09d</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </m.article>
        </div>

        {/* Supporting Reliability Tiles */}
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-5">
            <Timer className="h-5 w-5 text-lime" aria-hidden="true" />
            <h4 className="mt-3 text-base font-bold text-white">
              Biteship 4s Timeout + Fallback Lokal
            </h4>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">
              Cek ongkir tetap berjalan tanpa error HTTP 500 bila API kurir
              lambat atau dibatasi, sambil mencatat flag{" "}
              <span className="font-mono text-zinc-100">local_fallback</span>.
            </p>
          </div>
          <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-5">
            <FileCode2 className="h-5 w-5 text-lime" aria-hidden="true" />
            <h4 className="mt-3 text-base font-bold text-white">
              Dokumen On-the-Fly Tanpa Disk
            </h4>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">
              PDF <em>Dispute Pack</em> &amp; <em>Tax Declaration</em> dirender
              murni dengan <span className="font-mono text-zinc-100">pdf-lib</span>{" "}
              langsung dari payload terverifikasi di Neon PostgreSQL.
            </p>
          </div>
          <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-5">
            <Lock className="h-5 w-5 text-lime" aria-hidden="true" />
            <h4 className="mt-3 text-base font-bold text-white">
              Publik Tanpa Login &amp; Terisolasi
            </h4>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">
              Dilengkapi rate limit berbasis database (15 audit/jam per IP
              ter-hash) tanpa CAPTCHA yang menghambat pengujian juri.
            </p>
          </div>
        </div>

        {/* Mobile Perf Callout */}
        <div className="mt-6 flex items-center justify-center gap-2 text-center text-xs text-zinc-400">
          <Cpu className="h-3.5 w-3.5 shrink-0 text-lime" aria-hidden="true" />
          <span>
            Halaman ini bebas WebGL/Three.js agar terbuka instan di browser
            mobile &amp; QR Poster Instagram.
          </span>
        </div>
      </div>
    </section>
  );
}
