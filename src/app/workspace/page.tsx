import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { MotionProvider } from "@/components/landing/LandingMotionProvider";
import UploadWorkspaceForm from "@/components/workspace/UploadWorkspaceForm";

export default function WorkspaceEntryPage() {
  return (
    <MotionProvider>
      <div className="min-h-screen bg-cream text-ink">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:inline-flex focus:min-h-[44px] focus:items-center focus:rounded-full focus:bg-charcoal focus:px-4 focus:text-sm focus:font-semibold focus:text-lime focus:outline-none focus:ring-2 focus:ring-lime"
        >
          Langsung ke konten utama
        </a>
        <header className="sticky top-0 z-10 border-b border-border-soft bg-cream/95 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full pr-3 text-sm font-semibold text-charcoal transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>SettleGuard AI</span>
            </Link>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-charcoal">
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Data terpisah per sesi</span>
              <span className="sm:hidden">Terpisah aman</span>
            </span>
          </div>
        </header>

        <main
          id="main-content"
          className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6 sm:py-12"
        >
          <div className="max-w-2xl space-y-2">
            <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
              Cek laporan penjualan toko Anda
            </h1>
            <p className="text-sm leading-relaxed text-muted sm:text-base">
              Atur sendiri skenario, nominal potongan, berat timbangan, dan omzet
              pajak untuk menguji setiap fitur dengan akurat, atau unggah file
              CSV maupun Excel dari Shopee dan TikTok Shop Anda sendiri.
            </p>
          </div>

          <UploadWorkspaceForm />
        </main>
      </div>
    </MotionProvider>
  );
}
