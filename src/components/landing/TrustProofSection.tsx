"use client";

import { useState } from "react";
import { AnimatePresence, m } from "framer-motion";
import { FileCheck2, RotateCcw, ShieldAlert, ShieldCheck } from "lucide-react";
import { HeroCtaGroup } from "./DemoLaunchButton";
import { EASE_OUT_EXPO } from "./LandingMotionProvider";

const CHAIN_ITEMS = [
  {
    step: "1",
    label: "Laporan diterima",
    normalDetail: "25 pesanan tercatat utuh",
    tamperedDetail: "1 angka diubah diam-diam",
  },
  {
    step: "2",
    label: "Hasil perhitungan",
    normalDetail: "Cocok dengan catatan awal",
    tamperedDetail: "Kode pengaman tidak cocok",
  },
  {
    step: "3",
    label: "Dokumen disetujui",
    normalDetail: "Seluruh riwayat terverifikasi",
    tamperedDetail: "Perubahan langsung terdeteksi",
  },
];

const GUARANTEES = [
  {
    title: "Angka selalu cocok",
    body: "Setiap nominal pada surat klaim dicocokkan ulang dengan hitungan asli agar selisih tetap Rp0.",
  },
  {
    title: "Dokumen siap pakai",
    body: "Begitu Anda menyetujui, surat klaim PDF, surat pajak PDF, dan daftar harga baru CSV langsung siap diunduh.",
  },
  {
    title: "Data terpisah otomatis",
    body: "Setiap file yang Anda unggah diproses di ruang kerja tersendiri sehingga tidak tercampur dengan pengguna lain.",
  },
];

export function TrustProofSection() {
  const [tampered, setTampered] = useState(false);

  return (
    <section
      id="bukti-riwayat"
      aria-labelledby="bukti-riwayat-heading"
      className="bg-charcoal text-white"
    >
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <div className="grid gap-10 border-b border-white/15 pb-14 lg:grid-cols-12 lg:items-start">
          <div className="space-y-5 lg:col-span-5">
            <p className="font-mono text-xs font-bold tracking-wider text-lime uppercase">
              Bukti Riwayat Anti-Diubah
            </p>
            <h2
              id="bukti-riwayat-heading"
              className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl"
            >
              Coba ubah satu angka. Riwayat langsung memberi tanda.
            </h2>
            <p className="text-sm leading-relaxed text-zinc-300 sm:text-base">
              Setiap langkah pengecekan dan keputusan Anda dikunci berurutan.
              Bila ada satu huruf atau angka berubah di tengah jalan, sistem
              langsung menunjukkan baris mana yang tidak asli.
            </p>

            <button
              type="button"
              onClick={() => setTampered((prev) => !prev)}
              aria-pressed={tampered}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-full border px-5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime ${
                tampered
                  ? "border-lime bg-lime text-ink hover:bg-lime-hover"
                  : "border-white/30 bg-transparent text-white hover:bg-white/10"
              }`}
            >
              {tampered ? (
                <>
                  <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Kembalikan Data Asli</span>
                </>
              ) : (
                <>
                  <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Simulasikan Perubahan 1 Angka</span>
                </>
              )}
            </button>
          </div>

          <div className="space-y-4 lg:col-span-7">
            <AnimatePresence mode="wait" initial={false}>
              <m.div
                key={tampered ? "tampered" : "intact"}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                className={`flex items-center gap-2.5 border-b pb-3 text-sm font-bold ${
                  tampered
                    ? "border-danger-dark/50 text-danger-dark"
                    : "border-lime/40 text-lime"
                }`}
              >
                {tampered ? (
                  <>
                    <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span>Terdeteksi perubahan pada catatan #1 (rantai terputus)</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span>Semua catatan utuh dan terverifikasi</span>
                  </>
                )}
              </m.div>
            </AnimatePresence>

            <div className="divide-y divide-white/12">
              {CHAIN_ITEMS.map((item) => (
                <div
                  key={item.step}
                  className="flex flex-col justify-between gap-2 py-4 sm:flex-row sm:items-center"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold ${
                        tampered
                          ? "bg-danger-dark text-charcoal-deep"
                          : "bg-lime text-ink"
                      }`}
                    >
                      {item.step}
                    </span>
                    <span className="font-semibold text-white">
                      {item.label}
                    </span>
                  </div>
                  <span
                    className={`text-sm font-medium ${
                      tampered ? "text-danger-dark" : "text-zinc-300"
                    }`}
                  >
                    {tampered ? item.tamperedDetail : item.normalDetail}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="grid gap-8 border-b border-white/15 py-12 md:grid-cols-3 md:gap-10">
          {GUARANTEES.map((item) => (
            <div key={item.title} className="space-y-2">
              <FileCheck2
                className="h-5 w-5 text-lime"
                aria-hidden="true"
              />
              <h3 className="text-lg font-bold text-white">{item.title}</h3>
              <p className="text-sm leading-relaxed text-zinc-300">
                {item.body}
              </p>
            </div>
          ))}
        </div>

        <div className="flex flex-col justify-between gap-8 pt-12 lg:flex-row lg:items-center">
          <div className="max-w-xl space-y-2">
            <h3 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Siap cek laporan toko Anda sekarang?
            </h3>
            <p className="text-sm text-zinc-300 sm:text-base">
              Mulai dari data contoh bawaan atau langsung unggah file penjualan
              Anda sendiri.
            </p>
          </div>
          <HeroCtaGroup tone="dark" />
        </div>
      </div>
    </section>
  );
}
