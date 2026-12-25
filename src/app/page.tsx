import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";

export default function HomePage() {
  return (
    <main className="min-h-screen bg-cream text-ink flex flex-col justify-center items-center px-6 py-16">
      <div className="max-w-2xl w-full bg-white/80 border border-border-soft rounded-3xl p-8 md:p-12 shadow-sm">
        <div className="inline-flex items-center gap-2 rounded-full bg-charcoal text-lime px-4 py-1.5 text-xs font-semibold tracking-wide mb-6">
          <ShieldCheck className="w-4 h-4" />
          SETTLEGUARD AI — FOUNDATION
        </div>
        <h1 className="text-3xl md:text-5xl font-extrabold tracking-tight leading-tight text-ink mb-4">
          Audit Settlement Shopee &amp; TikTok Shop Tanpa Salah Hitung.
        </h1>
        <p className="text-muted text-base md:text-lg leading-relaxed mb-8">
          Verifikasi diskon admin Permen UMKM 3/2026, retur COD, selisih berat
          ongkir, radar pajak PMK 37/2025, dan erosi margin SKU dalam satu
          workspace otonom tanpa login.
        </p>
        <div className="flex flex-col sm:flex-row gap-3">
          <Link
            href="/workspace"
            className="inline-flex items-center justify-center gap-2 rounded-full bg-lime hover:bg-lime-hover text-ink font-semibold px-6 py-3.5 transition-colors"
          >
            Buka Workspace Audit
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </main>
  );
}
