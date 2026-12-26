"use client";

import { RotateCcw } from "lucide-react";
import { ActionableErrorView } from "@/components/shared/ActionableErrorView";

export default function WorkspaceBatchError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ActionableErrorView
      title="Data pengecekan gagal dimuat sementara"
      whatHappened="Kami belum berhasil mengambil rincian sesi pengecekan ini. Data yang sudah tersimpan tidak terhapus."
      steps={[
        "Tekan Muat Ulang Data untuk mencoba mengambil data kembali.",
        "Pastikan koneksi internet stabil lalu tunggu beberapa detik.",
        "Jika masih gagal, mulai sesi pengecekan baru dari halaman Unggah File.",
      ]}
      primaryAction={
        <button
          type="button"
          onClick={() => reset()}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-lime px-6 text-sm font-bold text-ink transition-colors hover:bg-lime-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
        >
          <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Muat Ulang Data</span>
        </button>
      }
      secondaryHref="/workspace"
      secondaryLabel="Mulai Cek Baru"
      referenceCode={error.digest}
    />
  );
}
