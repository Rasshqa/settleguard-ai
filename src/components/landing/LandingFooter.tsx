import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { HeroCtaGroup } from "./DemoLaunchButton";

export function LandingFooter() {
  return (
    <footer className="bg-cream text-ink">
      {/* Final Repeat CTA Band */}
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="rounded-3xl border border-charcoal-deep bg-charcoal p-7 text-white shadow-lg sm:p-12">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7">
              <span className="inline-flex items-center rounded-full bg-lime/15 px-3 py-1 font-mono text-xs font-semibold text-lime border border-lime/30">
                SIAP DIUJI LANGSUNG
              </span>
              <h2 className="mt-4 text-2xl font-extrabold tracking-tight leading-tight text-white sm:text-4xl">
                Jalankan Audit Otonom Pertama dalam Satu Klik.
              </h2>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-zinc-300 sm:text-base">
                Akses penuh ke konsol penalaran langsung, 3 gerbang{" "}
                <em>Human-in-the-Loop</em>, unduhan PDF/CSV deterministik, dan
                verifikasi rantai SHA-256 tanpa perlu membuat akun.
              </p>
            </div>
            <div className="lg:col-span-5">
              <HeroCtaGroup tone="dark" showTertiary={false} />
            </div>
          </div>
        </div>

        {/* Competition Trust & Transparency Strip */}
        <div className="mt-10 rounded-3xl border border-border-soft bg-white px-6 py-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-cream-soft text-charcoal">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-bold text-ink">
                  Tech League 2026 — GDGoC IPB University
                </p>
                <p className="text-xs leading-relaxed text-zinc-600">
                  Transparansi data: seluruh contoh toko (&ldquo;Kopi Nusantara
                  Sintetis&rdquo;), NPWP, resi, dan foto timbangan menggunakan{" "}
                  <strong>100% data sintetis (Zero Real PII)</strong>. Tidak ada
                  kredensial atau data pribadi asli yang disimpan.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span className="rounded-full border border-border-soft bg-cream px-3 py-1 font-mono text-[11px] font-semibold text-charcoal">
                Zero Real PII
              </span>
              <span className="rounded-full border border-border-soft bg-cream px-3 py-1 font-mono text-[11px] font-semibold text-charcoal">
                Tanpa Login
              </span>
            </div>
          </div>
        </div>

        {/* Bottom Links */}
        <div className="mt-8 flex flex-col items-start justify-between gap-4 border-t border-border-soft pt-6 text-xs text-zinc-600 sm:flex-row sm:items-center">
          <p>
            © 2026 SettleGuard AI. Dibangun untuk kompetisi inovasi agen AI
            UMKM digital Indonesia.
          </p>
          <div className="flex flex-wrap items-center gap-4 font-medium">
            <a
              href="#alur-hitl"
              className="hover:text-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal rounded"
            >
              Alur HITL
            </a>
            <a
              href="#keunggulan-teknis"
              className="hover:text-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal rounded"
            >
              Keunggulan Teknis
            </a>
            <Link
              href="/workspace"
              className="hover:text-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal rounded"
            >
              Workspace
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
