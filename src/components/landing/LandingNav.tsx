"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, ShieldCheck, X } from "lucide-react";
import { DemoLaunchButton } from "./DemoLaunchButton";

export function LandingNav() {
  const [navError, setNavError] = useState<string | null>(null);

  return (
    <header className="sticky top-0 z-40 border-b border-border-soft/80 bg-cream/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center gap-2.5 rounded-full pr-2 text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal focus-visible:ring-offset-2 focus-visible:ring-offset-cream"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-charcoal text-lime">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="flex flex-col leading-none">
            <span className="text-sm sm:text-base font-extrabold tracking-tight text-ink">
              SettleGuard AI
            </span>
            <span className="hidden sm:block text-[11px] font-medium text-zinc-600">
              Audit UMKM Otonom
            </span>
          </span>
        </Link>

        <nav
          aria-label="Navigasi utama"
          className="flex items-center gap-1 sm:gap-2"
        >
          <a
            href="#alur-hitl"
            className="hidden md:inline-flex min-h-[44px] items-center rounded-full px-3.5 text-sm font-medium text-zinc-700 hover:bg-cream-soft hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
          >
            Alur HITL
          </a>
          <a
            href="#keunggulan-teknis"
            className="hidden md:inline-flex min-h-[44px] items-center rounded-full px-3.5 text-sm font-medium text-zinc-700 hover:bg-cream-soft hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
          >
            Keunggulan Teknis
          </a>
          <Link
            href="/workspace"
            className="hidden sm:inline-flex min-h-[44px] items-center rounded-full px-3.5 text-sm font-medium text-zinc-700 hover:bg-cream-soft hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
          >
            Masuk Workspace
          </Link>
          <DemoLaunchButton
            preset="standard"
            label="Coba Demo"
            loadingLabel="Memuat..."
            variant="lime"
            className="px-4 py-2 text-xs sm:text-sm shrink-0"
            onError={setNavError}
          />
        </nav>
      </div>

      {navError && (
        <div
          role="alert"
          className="border-t border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-900 sm:px-6"
        >
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 font-medium">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
              {navError}
            </span>
            <button
              type="button"
              onClick={() => setNavError(null)}
              aria-label="Tutup pesan kesalahan"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full hover:bg-red-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
