import { DemoLaunchButton } from "@/components/landing/DemoLaunchButton";
import { ActionableErrorView } from "@/components/shared/ActionableErrorView";

export default function WorkspaceBatchNotFoundPage() {
  return (
    <ActionableErrorView
      code="404"
      title="Data pengecekan ini tidak ditemukan"
      whatHappened="Tautan hasil pengecekan yang Anda buka tidak cocok dengan data yang tersimpan, atau tautan terpotong saat disalin."
      steps={[
        "Pastikan seluruh tautan tersalin lengkap tanpa spasi atau huruf yang hilang.",
        "Coba jalankan data contoh di bawah untuk langsung melihat cara kerja pengecekan.",
        "Atau unggah ulang file laporan penjualan toko Anda untuk membuat sesi baru.",
      ]}
      primaryAction={
        <DemoLaunchButton
          preset="standard"
          label="Coba Data Contoh"
          loadingLabel="Menyiapkan..."
          variant="lime"
          className="min-h-[48px] px-6 text-sm font-bold"
        />
      }
      secondaryHref="/workspace"
      secondaryLabel="Unggah File Baru"
    />
  );
}
