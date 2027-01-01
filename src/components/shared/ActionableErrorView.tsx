import Link from "next/link";
import { AlertCircle, ArrowLeft, Home } from "lucide-react";
import Image from "next/image";

interface ActionableErrorViewProps {
  code?: string;
  title: string;
  whatHappened: string;
  steps: string[];
  primaryAction?: React.ReactNode;
  secondaryHref?: string;
  secondaryLabel?: string;
  referenceCode?: string;
}

export function ActionableErrorView({
  code,
  title,
  whatHappened,
  steps,
  primaryAction,
  secondaryHref = "/",
  secondaryLabel = "Kembali ke Beranda",
  referenceCode,
}: ActionableErrorViewProps) {
  return (
    <div className="min-h-screen bg-cream text-ink">
      <header className="border-b border-border-soft bg-cream">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full pr-3 text-sm font-semibold text-charcoal transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>SettleGuard AI</span>
          </Link>
          <Image src="/settleguard-logo.png" width={24} height={24} alt="" className="size-6 object-contain" />
        </div>
      </header>

      <main className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-2xl flex-col justify-center px-4 py-14 sm:px-6">
        <div className="space-y-8">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-bold tracking-wide text-danger uppercase">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{code ? `Kode ${code}` : "Terjadi Kendala"}</span>
            </div>

            <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-ink sm:text-4xl">
              {title}
            </h1>

            <p className="text-base leading-relaxed text-muted">
              {whatHappened}
            </p>
          </div>

          <section
            aria-labelledby="fix-steps-heading"
            className="space-y-4 border-t border-b border-border-soft py-6"
          >
            <h2
              id="fix-steps-heading"
              className="text-sm font-bold tracking-wide text-ink uppercase"
            >
              Cara memperbaikinya
            </h2>
            <ol className="space-y-3">
              {steps.map((step, index) => (
                <li
                  key={step}
                  className="flex items-start gap-3 text-sm leading-relaxed text-charcoal sm:text-base"
                >
                  <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-charcoal font-mono text-xs font-bold text-lime">
                    {index + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </section>

          <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            {primaryAction}
            <Link
              href={secondaryHref}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-charcoal/25 bg-white px-6 text-sm font-semibold text-ink transition-colors hover:bg-cream-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
            >
              <Home className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{secondaryLabel}</span>
            </Link>
          </div>

          {referenceCode && (
            <details className="text-xs text-muted">
              <summary className="inline-flex min-h-[44px] items-center font-medium underline underline-offset-4 hover:text-ink">
                Lihat kode rujukan (untuk bantuan)
              </summary>
              <p className="mt-1 font-mono text-xs text-charcoal">
                {referenceCode}
              </p>
            </details>
          )}
        </div>
      </main>
    </div>
  );
}
