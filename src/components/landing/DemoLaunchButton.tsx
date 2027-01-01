"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, Loader2 } from "lucide-react";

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
    "group inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full font-bold transition-colors duration-150 active:scale-[0.98] disabled:opacity-65 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2";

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
          className="mt-2 flex max-w-sm items-start gap-1.5 text-sm font-medium text-danger"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{localError}</span>
        </p>
      )}
    </>
  );
}
