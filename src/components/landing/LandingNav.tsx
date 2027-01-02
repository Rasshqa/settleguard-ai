"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { Brand } from "./Brand";

const links = [
  ["Cara kerja", "#cara-kerja"],
  ["Fitur", "#kebocoran-umum"],
  ["Jejak audit", "#bukti-riwayat"],
  ["FAQ", "#faq"],
];

export function LandingNav() {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [open]);

  return (
    <header
      className="sticky top-0 z-40 border-b border-ink/20 bg-cream"
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <div className="mx-auto flex h-[68px] max-w-[1248px] items-center justify-between gap-2 px-5 md:h-20 md:px-8">
        <Brand />
        <nav aria-label="Navigasi utama" className="hidden gap-6 text-sm font-semibold lg:flex xl:gap-10">
          {links.map(([label, href]) => (
            <a key={href} href={href} className="flex min-h-11 items-center underline-offset-6 hover:underline">
              {label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/workspace" className="inline-flex min-h-11 items-center gap-2.5 rounded-full bg-ink px-5 text-sm font-bold text-white transition-colors hover:bg-charcoal focus-visible:outline-2 focus-visible:outline-offset-4 max-[374px]:hidden">
            <span className="hidden sm:inline">Buka ruang kerja</span>
            <span className="sm:hidden">Demo</span>
            <ArrowUpRight className="size-[18px] text-lime" aria-hidden />
          </Link>
          <button
            type="button"
            className="grid size-11 place-items-center rounded-full hover:bg-cream-soft lg:hidden"
            aria-label={open ? "Tutup menu navigasi" : "Buka menu navigasi"}
            aria-expanded={open}
            aria-controls="mobile-landing-nav"
            onClick={() => setOpen(!open)}
            ref={trigger}
          >
            {open ? <X aria-hidden /> : <Menu aria-hidden />}
          </button>
        </div>
      </div>
      <nav
        id="mobile-landing-nav"
        aria-label="Menu seluler"
        hidden={!open}
        className="absolute inset-x-0 top-full border-y border-ink/20 bg-cream px-5 py-3 shadow-md lg:hidden"
      >
        {links.map(([label, href]) => (
          <a key={href} href={href} onClick={() => setOpen(false)}
            className="flex min-h-12 items-center border-b border-border-soft font-semibold">
            {label}
          </a>
        ))}
        <Link href="/workspace" className="flex min-h-12 items-center gap-2 font-bold">
          Buka ruang kerja <ArrowUpRight className="size-4" aria-hidden />
        </Link>
      </nav>
    </header>
  );
}
