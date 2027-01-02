import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import Image from "next/image";

interface LegalPageShellProps {
  title: string;
  subtitle: string;
  updatedAt: string;
  activePath: "/terms" | "/privacy" | "/disclaimer";
  children: React.ReactNode;
}

const LEGAL_LINKS = [
  { href: "/privacy", label: "Kebijakan Privasi" },
  { href: "/terms", label: "Syarat & Ketentuan" },
  { href: "/disclaimer", label: "Penafian Pajak" },
] as const;

export function LegalPageShell({
  title,
  subtitle,
  updatedAt,
  activePath,
  children,
}: LegalPageShellProps) {
  return (
    <div className="min-h-screen bg-cream text-ink">
      <header className="sticky top-0 z-20 border-b border-border-soft bg-cream/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full pr-3 text-sm font-semibold text-charcoal transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Kembali ke Beranda</span>
          </Link>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-charcoal">
            <Image src="/settleguard-logo.png" width={20} height={20} alt="" className="size-5 shrink-0 object-contain" />
            <span>SettleGuard AI</span>
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-16">
        <nav
          aria-label="Dokumen hukum"
          className="mb-8 flex flex-wrap gap-2 border-b border-border-soft pb-6"
        >
          {LEGAL_LINKS.map((link) => {
            const active = link.href === activePath;
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-[44px] items-center rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal ${
                  active
                    ? "border-charcoal bg-charcoal text-lime"
                    : "border-border-soft bg-white text-charcoal hover:bg-cream-soft"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <article className="space-y-10">
          <header className="space-y-3 border-b border-border-soft pb-8">
            <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
              {title}
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-muted">
              {subtitle}
            </p>
            <p className="font-mono text-xs text-muted">
              Berlaku sejak: {updatedAt} · Pengelola: Pengelola SettleGuard AI
            </p>
          </header>

          <div className="space-y-8 text-sm leading-relaxed text-charcoal sm:text-base">
            {children}
          </div>

          <section className="border-t border-border-soft pt-8 text-sm text-muted">
            <p>
              Pertanyaan atau permintaan penghapusan data dapat dikirim ke{" "}
              <a
                href="mailto:legal@settleguard.app"
                className="font-semibold text-ink underline underline-offset-4 hover:text-charcoal"
              >
                legal@settleguard.app
              </a>
              .
            </p>
          </section>
        </article>
      </main>
    </div>
  );
}
