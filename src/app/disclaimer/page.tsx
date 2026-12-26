import type { Metadata } from "next";
import { LegalPageShell } from "@/components/legal/LegalPageShell";

export const metadata: Metadata = {
  title: "Penafian Pajak & Keuangan | SettleGuard AI",
  description:
    "Penafian resmi bahwa SettleGuard AI bukan konsultan pajak, akuntan publik, atau penasihat hukum.",
};

export default function DisclaimerPage() {
  return (
    <LegalPageShell
      title="Penafian Pajak & Keuangan"
      subtitle="Mohon baca penjelasan ini sebelum menggunakan hasil perhitungan untuk keperluan pelaporan pajak atau klaim resmi."
      updatedAt="26 Desember 2026"
      activePath="/disclaimer"
    >
      <section className="space-y-2.5">
        <h2 className="text-xl font-bold text-ink">
          1. Bukan Konsultan Pajak atau Penasihat Hukum
        </h2>
        <p>
          SettleGuard AI adalah alat bantu perhitungan dan penyusunan draf
          dokumen. Layanan ini bukan konsultan pajak resmi, akuntan publik,
          penasihat hukum, ataupun perwakilan resmi dari Shopee, TikTok Shop,
          maupun Direktorat Jenderal Pajak (DJP).
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-xl font-bold text-ink">
          2. Sifat Indikatif Perhitungan
        </h2>
        <p>
          Seluruh perhitungan selisih potongan admin, ongkir retur COD, batas
          omzet tahunan Rp500.000.000, perkiraan PPh 22, serta rekomendasi harga
          jual bersifat indikatif dan sepenuhnya bergantung pada keakuratan data
          yang Anda masukkan.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-xl font-bold text-ink">
          3. Verifikasi Sebelum Pengajuan Resmi
        </h2>
        <p>
          Peraturan perpajakan dan kebijakan biaya marketplace dapat berubah
          sewaktu-waktu. Sebelum mengajukan banding resmi kepada marketplace
          atau menyampaikan laporan pajak kepada otoritas terkait, Anda tetap
          wajib mencocokkan kembali bukti transaksi asli dan berkonsultasi
          dengan konsultan pajak terdaftar bila diperlukan.
        </p>
      </section>
    </LegalPageShell>
  );
}
