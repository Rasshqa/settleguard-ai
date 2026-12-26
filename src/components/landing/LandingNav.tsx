"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, m } from "framer-motion";
import { AlertCircle, Menu, ShieldCheck, X } from "lucide-react";
import { DemoLaunchButton } from "./DemoLaunchButton";
import { EASE_OUT_EXPO } from "./LandingMotionProvider";

export function LandingNav() {
  const [navError, setNavError] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  return (
    <header className="sticky top-0 z-40 border-b border-border-soft bg-cream/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center gap-2.5 rounded-full pr-2 text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal focus-visible:ring-offset-2 focus-visible:ring-offset-cream"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-charcoal text-lime">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="flex flex-col leading-none">
            <span className="text-sm font-extrabold tracking-tight text-ink sm:text-base">
              SettleGuard AI
            </span>
            <span className="hidden text-[11px] font-medium text-muted sm:block">
              Cek Potongan Toko Online
            </span>
          </span>
        </Link>

        <nav aria-label="Navigasi utama" className="flex items-center gap-1 sm:gap-2">
          <a
            href="#cara-kerja"
            className="hidden min-h-[44px] items-center rounded-full px-3.5 text-sm font-medium text-charcoal transition-colors hover:bg-cream-soft hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal md:inline-flex"
          >
            Cara Kerja
          </a>
          <a
            href="#kebocoran-umum"
            className="hidden min-h-[44px] items-center rounded-full px-3.5 text-sm font-medium text-charcoal transition-colors hover:bg-cream-soft hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal md:inline-flex"
          >
            Kebocoran Umum
          </a>
          <a
            href="#bukti-riwayat"
            className="hidden min-h-[44px] items-center rounded-full px-3.5 text-sm font-medium text-charcoal transition-colors hover:bg-cream-soft hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal md:inline-flex"
          >
            Bukti Riwayat
          </a>
          <Link
            href="/workspace"
            className="hidden min-h-[44px] items-center rounded-full px-3.5 text-sm font-medium text-charcoal transition-colors hover:bg-cream-soft hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal sm:inline-flex"
          >
            Unggah File
          </Link>
          <DemoLaunchButton
            preset="standard"
            label="Cek Data Contoh"
            loadingLabel="Memuat..."
            variant="lime"
            className="shrink-0 px-4 py-2 text-xs sm:text-sm"
            onError={setNavError}
          />
          <button
            ref={menuButtonRef}
            type="button"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-landing-nav"
            aria-label={mobileMenuOpen ? "Tutup menu navigasi" : "Buka menu navigasi"}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-border-soft bg-white text-charcoal transition-colors hover:bg-cream-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal md:hidden"
          >
            {mobileMenuOpen ? (
              <X className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
          </button>
        </nav>
      </div>

      <AnimatePresence>
        {mobileMenuOpen && (
          <m.div
            id="mobile-landing-nav"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
            className="border-t border-border-soft bg-cream px-4 py-3 md:hidden"
          >
            <nav aria-label="Menu navigasi mobile" className="flex flex-col gap-1">
              <a
                href="#cara-kerja"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-[44px] items-center rounded-2xl px-3.5 text-sm font-semibold text-ink transition-colors hover:bg-cream-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
              >
                Cara Kerja (3 Langkah)
              </a>
              <a
                href="#kebocoran-umum"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-[44px] items-center rounded-2xl px-3.5 text-sm font-semibold text-ink transition-colors hover:bg-cream-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
              >
                4 Kebocoran yang Sering Terlewat
              </a>
              <a
                href="#bukti-riwayat"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-[44px] items-center rounded-2xl px-3.5 text-sm font-semibold text-ink transition-colors hover:bg-cream-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
              >
                Bukti Riwayat Anti-Diubah
              </a>
              <Link
                href="/workspace"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-[44px] items-center rounded-2xl px-3.5 text-sm font-semibold text-ink transition-colors hover:bg-cream-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
              >
                Unggah File Toko Saya
              </Link>
            </nav>
          </m.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {navError && (
          <m.div
            role="alert"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            className="border-t border-danger/30 bg-danger-soft px-4 py-2 text-xs text-danger sm:px-6"
          >
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 font-medium">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                {navError}
              </span>
              <button
                type="button"
                onClick={() => setNavError(null)}
                aria-label="Tutup pesan kesalahan"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full transition-colors hover:bg-danger/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </header>
  );
}
