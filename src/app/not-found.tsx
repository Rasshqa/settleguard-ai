import Link from "next/link";
import { Upload } from "lucide-react";
import { ActionableErrorView } from "@/components/shared/ActionableErrorView";

export default function NotFoundPage() {
  return (
    <ActionableErrorView
      code="404"
      title="Halaman ini tidak ditemukan"
      whatHappened="Tautan yang Anda buka mungkin sudah berubah, salah ketik, atau memang tidak tersedia di SettleGuard AI."
      steps={[
        "Periksa kembali ejaan alamat halaman di bilah browser Anda.",
        "Gunakan tombol di bawah untuk langsung memulai pengecekan laporan toko.",
        "Atau kembali ke halaman utama untuk melihat cara kerja aplikasi.",
      ]}
      primaryAction={
        <Link
          href="/workspace"
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-lime px-6 text-sm font-bold text-ink transition-colors hover:bg-lime-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
        >
          <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Mulai Cek Laporan</span>
        </Link>
      }
      secondaryHref="/"
      secondaryLabel="Kembali ke Beranda"
    />
  );
}
