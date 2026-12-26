"use client";

import { RotateCcw } from "lucide-react";
import { ActionableErrorView } from "@/components/shared/ActionableErrorView";

export default function GlobalRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ActionableErrorView
      title="Terjadi kendala saat membuka halaman"
      whatHappened="Halaman gagal dimuat karena gangguan sementara pada perangkat atau koneksi Anda."
      steps={[
        "Tekan tombol Coba Lagi di bawah untuk memuat ulang halaman.",
        "Periksa koneksi internet Anda lalu pastikan jaringan tidak terputus.",
        "Jika kendala berulang, kembali ke beranda lalu buka ulang fitur yang dibutuhkan.",
      ]}
      primaryAction={
        <button
          type="button"
          onClick={() => reset()}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-lime px-6 text-sm font-bold text-ink transition-colors hover:bg-lime-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
        >
          <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Coba Lagi</span>
        </button>
      }
      secondaryHref="/"
      secondaryLabel="Kembali ke Beranda"
      referenceCode={error.digest}
    />
  );
}
