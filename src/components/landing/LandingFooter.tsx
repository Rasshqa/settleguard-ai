import Link from "next/link";
import { Brand } from "./Brand";

export function LandingFooter() {
  return (
    <footer className="border-t border-white/12 bg-charcoal-deep text-zinc-300">
      <div className="mx-auto flex max-w-[1248px] flex-col gap-8 px-5 py-12 sm:px-8 md:flex-row md:items-start md:justify-between">
        <div className="max-w-sm space-y-3">
          <Brand dark />
          <p className="text-xs leading-relaxed text-zinc-400">
            Cek biaya dan margin toko online dengan data simulasi Shopee dan TikTok Shop.
          </p>
        </div>

        <nav
          aria-label="Tautan footer"
          className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm"
        >
          <Link
            href="/workspace"
            className="inline-flex min-h-[44px] items-center font-semibold text-lime transition-colors hover:text-lime-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime"
          >
            Buka ruang kerja
          </Link>
          <Link
            href="/privacy"
            className="inline-flex min-h-[44px] items-center text-zinc-300 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime"
          >
            Kebijakan Privasi
          </Link>
          <Link
            href="/terms"
            className="inline-flex min-h-[44px] items-center text-zinc-300 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime"
          >
            Syarat &amp; Ketentuan
          </Link>
          <Link
            href="/disclaimer"
            className="inline-flex min-h-[44px] items-center text-zinc-300 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime"
          >
            Penafian Pajak
          </Link>
        </nav>
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-[1248px] flex-col gap-2 px-5 py-5 text-xs text-zinc-400 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>&copy; 2026 Pengelola SettleGuard AI.</span>
          <span>Bukan layanan konsultan pajak resmi.</span>
        </div>
      </div>
    </footer>
  );
}
