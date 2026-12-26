"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, Loader2, Upload } from "lucide-react";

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
            "Terlalu banyak permintaan dalam waktu singkat. Tunggu beberapa menit lalu coba lagi.",
        };
      }
      return {
        ok: false,
        message:
          data?.error ??
          "Data contoh gagal dibuka sementara. Periksa koneksi Anda lalu coba tekan tombol lagi.",
      };
    }

    if (!data?.thread_id || typeof data.thread_id !== "string") {
      return {
        ok: false,
        message: "Balasan dari server belum lengkap. Silakan coba tekan tombol sekali lagi.",
      };
    }

    return { ok: true, threadId: data.thread_id };
  } catch {
    return {
      ok: false,
      message: "Koneksi internet terputus. Pastikan perangkat terhubung lalu coba kembali.",
    };
  }
}

export function DemoLaunchButton({
  preset = "standard",
  label,
  loadingLabel = "Menyiapkan...",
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
    "group inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full font-semibold transition-all duration-150 active:scale-[0.98] disabled:opacity-65 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2";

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
            <Loader2
              className="h-4 w-4 shrink-0 motion-safe:animate-spin"
              aria-hidden="true"
            />
            <span>{loadingLabel}</span>
          </>
        ) : (
          <>
            <span>{label}</span>
            <ArrowRight
              className="h-4 w-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </>
        )}
      </button>
      {localError && !onError && (
        <p
          role="alert"
          className="mt-2 inline-flex items-start gap-1.5 text-xs font-medium text-danger"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{localError}</span>
        </p>
      )}
    </>
  );
}

interface HeroCtaGroupProps {
  tone?: "light" | "dark";
}

export function HeroCtaGroup({ tone = "light" }: HeroCtaGroupProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function launchDemo() {
    if (loading) return;
    setLoading(true);
    setError(null);

    const result = await requestDemoBatch("standard");
    if (!result.ok) {
      setLoading(false);
      setError(result.message);
      return;
    }

    router.push(`/workspace/${encodeURIComponent(result.threadId)}`);
  }

  const secondaryClasses =
    tone === "dark"
      ? "border-white/25 text-white hover:bg-white/10 focus-visible:ring-lime focus-visible:ring-offset-charcoal"
      : "border-charcoal/25 text-ink hover:bg-cream-soft focus-visible:ring-charcoal focus-visible:ring-offset-cream";

  const alertClasses =
    tone === "dark"
      ? "border-danger-dark/50 bg-charcoal-deep text-danger-dark"
      : "border-danger/30 bg-danger-soft text-danger";

  return (
    <div className="space-y-3">
      <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <button
          type="button"
          onClick={launchDemo}
          disabled={loading}
          aria-busy={loading}
          className={`group inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-lime px-6 py-3 text-sm font-bold text-ink transition-all duration-150 hover:bg-lime-hover active:scale-[0.98] disabled:cursor-wait disabled:opacity-65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 sm:text-base ${
            tone === "dark"
              ? "focus-visible:ring-lime focus-visible:ring-offset-charcoal"
              : "focus-visible:ring-charcoal focus-visible:ring-offset-cream"
          }`}
        >
          {loading ? (
            <>
              <Loader2
                className="h-4 w-4 shrink-0 motion-safe:animate-spin"
                aria-hidden="true"
              />
              <span>Menyiapkan data contoh...</span>
            </>
          ) : (
            <>
              <span>Coba Dengan Data Contoh</span>
              <ArrowRight
                className="h-4 w-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </>
          )}
        </button>

        <Link
          href="/workspace"
          className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border px-6 py-3 text-sm font-semibold transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 sm:text-base ${secondaryClasses}`}
        >
          <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Atur Data Uji / Unggah File</span>
        </Link>
      </div>

      {error && (
        <div
          role="alert"
          className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm ${alertClasses}`}
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold">{error}</p>
            <p className="text-xs opacity-90">
              Cara memperbaiki: tunggu beberapa saat, pastikan koneksi stabil, atau buka halaman{" "}
              <Link href="/workspace" className="underline underline-offset-2">
                Unggah File
              </Link>
              .
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
