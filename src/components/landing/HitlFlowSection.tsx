"use client";

import { m } from "framer-motion";
import {
  ArrowRight,
  Check,
  FileDown,
  FileSpreadsheet,
  PencilLine,
  Scale,
  ShieldAlert,
  TrendingUp,
  X,
} from "lucide-react";

const GATES = [
  {
    step: "01",
    gateLabel: "GATE 1",
    title: "Dispute Pack",
    subtitle: "Banding Permen UMKM 3/2026, Retur COD & Selisih Ongkir",
    description:
      "Menyusun berkas sanggahan dari temuan deterministik: diskon admin UMKM 50% (Shopee 800→400 bps, TikTok 650→325 bps), beban retur COD di atas Rp0, serta bukti foto timbangan paket.",
    output: "PDF on-the-fly (pdf-lib)",
    outputIcon: FileDown,
    checks: [
      "Audit diskon admin & retur COD",
      "Ekstraksi resi + cek tarif Biteship (fallback lokal 4s)",
    ],
  },
  {
    step: "02",
    gateLabel: "GATE 2",
    title: "Tax Declaration",
    subtitle: "Surat Pernyataan UMKM PMK 37/2025 (Batas Rp500.000.000)",
    description:
      "Menggabungkan omzet YTD sebelumnya dengan omzet kotor Settlement Batch saat ini. Menampilkan status Aman, Mendekati, atau Melewati batas beserta estimasi PPh 22 sebesar 0,5% (50 bps) atas kelebihannya.",
    output: "PDF on-the-fly (pdf-lib)",
    outputIcon: FileDown,
    checks: [
      "Identitas fiktif Store Context dapat diedit",
      "Perhitungan ambang Rp500.000.000 deterministik",
    ],
  },
  {
    step: "03",
    gateLabel: "GATE 3",
    title: "SKU Price Update",
    subtitle: "Simulasi Proteksi Margin Bersih ≥ 15% (Kelipatan Rp500)",
    description:
      "Mendeteksi SKU dengan margin bersih di bawah 1500 bps lalu menghitung ulang rekomendasi harga jual ke atas kelipatan Rp500 secara langsung saat Anda menyesuaikan angka di drawer.",
    output: "CSV aman formula injection",
    outputIcon: FileSpreadsheet,
    checks: [
      "Terisolasi khusus per Settlement Batch",
      "Karakter awal =, +, -, @ dinetralkan otomatis",
    ],
  },
] as const;

const PIPELINE_STEPS = [
  "Unggah CSV/Excel",
  "Normalisasi Skema",
  "5 Aturan Deterministik",
  "Verifier Rp0 Diff",
  "3 Gerbang HITL",
  "PDF/CSV & Audit Chain",
];

const iconMap = {
  "01": ShieldAlert,
  "02": Scale,
  "03": TrendingUp,
} as const;

export function HitlFlowSection() {
  return (
    <section
      id="alur-hitl"
      className="scroll-mt-20 bg-lime py-16 text-ink sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <m.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ type: "spring", stiffness: 180, damping: 24 }}
          className="max-w-3xl"
        >
          <span className="inline-flex items-center rounded-full bg-charcoal px-3.5 py-1 font-mono text-xs font-semibold text-lime">
            HUMAN-IN-THE-LOOP WORKFLOW
          </span>
          <h2 className="mt-4 text-3xl font-extrabold tracking-tight leading-tight text-ink sm:text-4xl lg:text-5xl">
            Agen Menyiapkan Bukti. Manusia Memutuskan Eksekusi.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-charcoal sm:text-lg">
            Tidak ada pengajuan banding, pernyataan pajak, atau perubahan harga
            SKU yang berjalan diam-diam. SettleGuard AI berhenti rapi di tiga{" "}
            <em>HITL Gate</em> berurutan agar Anda selalu memegang kendali penuh
            sebelum dokumen permanen dibuat.
          </p>
        </m.div>

        {/* Three Sequential Gate Cards */}
        <div className="mt-12 grid grid-cols-1 gap-5 lg:grid-cols-3">
          {GATES.map((gate, index) => {
            const StepIcon = iconMap[gate.step];
            const OutputIcon = gate.outputIcon;
            return (
              <m.article
                key={gate.step}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{
                  type: "spring",
                  stiffness: 170,
                  damping: 22,
                  delay: index * 0.08,
                }}
                className="flex min-w-0 flex-col justify-between rounded-3xl border border-charcoal/15 bg-white p-6 shadow-sm sm:p-7"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 rounded-full bg-cream px-3 py-1 font-mono text-xs font-bold text-charcoal border border-border-soft">
                      <StepIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      {gate.gateLabel}
                    </span>
                    <span className="font-mono text-xs font-bold text-zinc-500">
                      {gate.step} / 03
                    </span>
                  </div>

                  <h3 className="mt-5 text-2xl font-extrabold tracking-tight text-ink">
                    {gate.title}
                  </h3>
                  <p className="mt-1 text-sm font-semibold text-charcoal">
                    {gate.subtitle}
                  </p>
                  <p className="mt-3 text-sm leading-relaxed text-zinc-700">
                    {gate.description}
                  </p>

                  <ul className="mt-4 space-y-2 border-t border-border-soft pt-4 text-xs font-medium text-charcoal">
                    {gate.checks.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Check
                          className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 space-y-3 border-t border-border-soft pt-4">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-900">
                      <Check className="h-3 w-3" aria-hidden="true" />
                      Approve
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-900">
                      <PencilLine className="h-3 w-3" aria-hidden="true" />
                      Edit
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-zinc-200 px-2.5 py-1 text-[11px] font-bold text-charcoal">
                      <X className="h-3 w-3" aria-hidden="true" />
                      Reject
                    </span>
                  </div>

                  <div className="inline-flex w-full items-center justify-between gap-2 rounded-2xl bg-charcoal px-3.5 py-2.5 text-xs font-mono text-white">
                    <span className="inline-flex items-center gap-2 min-w-0 truncate">
                      <OutputIcon className="h-4 w-4 shrink-0 text-lime" aria-hidden="true" />
                      <span className="truncate">{gate.output}</span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                  </div>
                </div>
              </m.article>
            );
          })}
        </div>

        {/* Human Override Contract & Sequence Bar */}
        <m.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ type: "spring", stiffness: 180, damping: 24, delay: 0.15 }}
          className="mt-8 rounded-3xl bg-charcoal p-5 text-white sm:p-6"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <p className="max-w-xl text-sm leading-relaxed text-zinc-200">
              Setiap pilihan <strong className="text-white">Edit</strong>{" "}
              mencatat selisih nilai sebelum dan sesudah (
              <span className="font-mono text-xs text-lime">
                human_override_diff
              </span>
              ) ke dalam <em>Audit Chain</em>. Pilihan{" "}
              <strong className="text-white">Reject</strong> melewati eksekusi
              dokumen tanpa menghentikan alur — agen otomatis lanjut ke gerbang
              berikutnya.
            </p>
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
              {PIPELINE_STEPS.map((label, i) => (
                <span key={label} className="inline-flex items-center gap-1.5">
                  <span className="rounded-full bg-white/10 px-2.5 py-1 text-zinc-100">
                    {label}
                  </span>
                  {i < PIPELINE_STEPS.length - 1 && (
                    <ArrowRight
                      className="h-3 w-3 shrink-0 text-lime"
                      aria-hidden="true"
                    />
                  )}
                </span>
              ))}
            </div>
          </div>
        </m.div>
      </div>
    </section>
  );
}
