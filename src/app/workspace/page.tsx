import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import UploadWorkspaceForm from "@/components/workspace/UploadWorkspaceForm";

export default function WorkspaceEntryPage() {
  return (
    <div className="min-h-screen bg-cream text-ink">
      <header className="border-b border-border-soft bg-cream/90 backdrop-blur sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-charcoal hover:text-ink"
          >
            <ArrowLeft className="w-4 h-4" />
            SettleGuard AI
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-charcoal text-lime px-3 py-1 text-xs font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" />
            Tanpa Login • Terisolasi per Batch
          </span>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-5 sm:px-8 py-10 space-y-8">
        <div className="space-y-2 max-w-3xl">
          <p className="text-xs font-mono uppercase tracking-wider text-muted">
            Settlement Batch Entry
          </p>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-ink">
            Mulai Audit Settlement Baru
          </h1>
          <p className="text-sm sm:text-base text-muted leading-relaxed">
            Pilih dataset demo sintetis 1-klik atau unggah laporan Shopee/TikTok
            Shop milik Anda sendiri. Setiap batch disimpan secara terisolasi di
            Neon PostgreSQL dan dapat di-refresh kapan saja.
          </p>
        </div>

        <UploadWorkspaceForm />
      </main>
    </div>
  );
}
