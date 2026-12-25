"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Loader2,
  Play,
  Sparkles,
  Upload,
} from "lucide-react";

type DemoPreset = "standard" | "schema_drift";

interface DemoLaunchButtonProps {
  preset?: DemoPreset;
  label: string;
  loadingLabel?: string;
  variant?: "lime" | "dark" | "ghost";
  className?: string;
  onError?: (message: string | null) => void;
}

async function requestDemoBatch(preset: DemoPreset): Promise<
  | { ok: true; threadId: string }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch("/api/v1/audits/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ use_demo: true, preset }),
    });

    let data: { thread_id?: string; error?: string } | null = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }

    if (!res.ok) {
      if (res.status === 429) {
        return {
          ok: false,
          message:
            data?.error ??
            "Batas demo sementara tercapai (15 audit/jam). Silakan coba beberapa saat lagi.",
        };
      }
      return {
        ok: false,
        message:
          data?.error ??
          "Gagal menyiapkan Settlement Batch demo. Silakan coba kembali.",
      };
    }

    if (!data?.thread_id || typeof data.thread_id !== "string") {
      return {
        ok: false,
        message: "Respons server tidak lengkap. Silakan coba kembali.",
      };
    }

    return { ok: true, threadId: data.thread_id };
  } catch {
    return {
      ok: false,
      message: "Koneksi terputus. Periksa jaringan Anda lalu coba kembali.",
    };
  }
}

export function DemoLaunchButton({
  preset = "standard",
  label,
  loadingLabel = "Menyiapkan Batch...",
  variant = "lime",
  className = "",
  onError,
}: DemoLaunchButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  async function handleClick() {
    if (loading) return;
    setLoading(true);
    setLocalError(null);
    onError?.(null);

    const result = await requestDemoBatch(preset);
    if (!result.ok) {
      setLoading(false);
      if (onError) {
        onError(result.message);
      } else {
        setLocalError(result.message);
      }
      return;
    }

    router.push(`/workspace/${encodeURIComponent(result.threadId)}`);
  }

  const baseStyles =
    "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full font-semibold transition-colors cursor-pointer disabled:opacity-65 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2";

  const variantStyles = {
    lime: "bg-lime hover:bg-lime-hover text-ink focus-visible:ring-charcoal focus-visible:ring-offset-cream",
    dark: "bg-charcoal hover:bg-charcoal-deep text-white focus-visible:ring-lime focus-visible:ring-offset-charcoal",
    ghost:
      "bg-transparent hover:bg-charcoal/5 text-charcoal focus-visible:ring-charcoal focus-visible:ring-offset-cream",
  }[variant];

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        disabled={loading}
        aria-busy={loading}
        className={`${baseStyles} ${variantStyles} ${className}`}
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
            <span>{loadingLabel}</span>
          </>
        ) : (
          <>
            <span>{label}</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </>
        )}
      </button>
      {localError && !onError && (
        <p
          role="alert"
          className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-red-700"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{localError}</span>
        </p>
      )}
    </>
  );
}

interface HeroCtaGroupProps {
  tone?: "light" | "dark";
  showTertiary?: boolean;
}

export function HeroCtaGroup({
  tone = "light",
  showTertiary = true,
}: HeroCtaGroupProps) {
  const router = useRouter();
  const [activePreset, setActivePreset] = useState<DemoPreset | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function launchPreset(preset: DemoPreset) {
    if (activePreset !== null) return;
    setActivePreset(preset);
    setError(null);

    const result = await requestDemoBatch(preset);
    if (!result.ok) {
      setActivePreset(null);
      setError(result.message);
      return;
    }

    router.push(`/workspace/${encodeURIComponent(result.threadId)}`);
  }

  const secondaryClasses =
    tone === "dark"
      ? "border-white/20 bg-white/10 text-white hover:bg-white/15 focus-visible:ring-lime focus-visible:ring-offset-charcoal"
      : "border-charcoal/15 bg-white text-ink hover:bg-cream-soft focus-visible:ring-charcoal focus-visible:ring-offset-cream";

  const tertiaryClasses =
    tone === "dark"
      ? "text-zinc-200 hover:text-lime focus-visible:ring-lime focus-visible:ring-offset-charcoal"
      : "text-charcoal hover:text-ink focus-visible:ring-charcoal focus-visible:ring-offset-cream";

  const alertClasses =
    tone === "dark"
      ? "border-red-400/40 bg-red-950/60 text-red-100"
      : "border-red-300 bg-red-50 text-red-900";

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
        <button
          type="button"
          onClick={() => launchPreset("standard")}
          disabled={activePreset !== null}
          aria-busy={activePreset === "standard"}
          className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-lime hover:bg-lime-hover text-ink font-semibold text-sm sm:text-base px-6 py-3 shadow-sm transition-colors cursor-pointer disabled:opacity-65 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
            tone === "dark"
              ? "focus-visible:ring-lime focus-visible:ring-offset-charcoal"
              : "focus-visible:ring-charcoal focus-visible:ring-offset-cream"
          }`}
        >
          {activePreset === "standard" ? (
            <>
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
              <span>Menyiapkan Demo Utama...</span>
            </>
          ) : (
            <>
              <Play className="h-4 w-4 shrink-0 fill-current" aria-hidden="true" />
              <span>Coba Demo Instan (Tanpa Login)</span>
            </>
          )}
        </button>

        <Link
          href="/workspace"
          className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border font-semibold text-sm sm:text-base px-6 py-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${secondaryClasses}`}
        >
          <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Unggah Laporan Sendiri</span>
        </Link>
      </div>

      {showTertiary && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-0.5">
          <button
            type="button"
            onClick={() => launchPreset("schema_drift")}
            disabled={activePreset !== null}
            aria-busy={activePreset === "schema_drift"}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-2 py-1 text-sm font-medium underline decoration-current/35 underline-offset-4 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${tertiaryClasses}`}
          >
            {activePreset === "schema_drift" ? (
              <>
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
                <span>Menyiapkan Demo Schema-Drift...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Uji Demo <em>Schema-Drift</em>
                </span>
              </>
            )}
          </button>
          <span
            className={`text-xs ${tone === "dark" ? "text-zinc-300" : "text-zinc-600"}`}
          >
            12 transaksi header berubah • uji cache SHA-256
          </span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm ${alertClasses}`}
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
