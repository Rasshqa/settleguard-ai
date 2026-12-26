import type { Metadata } from "next";
import { LegalPageShell } from "@/components/legal/LegalPageShell";

export const metadata: Metadata = {
  title: "Syarat & Ketentuan | SettleGuard AI",
  description: "Syarat dan ketentuan penggunaan layanan SettleGuard AI.",
};

export default function TermsPage() {
  return (
    <LegalPageShell
      title="Syarat & Ketentuan Penggunaan"
      subtitle="Aturan penggunaan layanan SettleGuard AI secara ringkas dan jelas."
      updatedAt="26 Desember 2026"
      activePath="/terms"
    >
      <section className="space-y-2.5">
        <h2 className="text-xl font-bold text-ink">1. Ruang Lingkup Layanan</h2>
        <p>
          SettleGuard AI adalah alat bantu perhitungan untuk memeriksa potongan
          biaya marketplace, ongkir retur COD, batas omzet pajak tahunan Rp500
          juta, serta perkiraan harga jual produk berdasarkan laporan yang Anda
          masukkan.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-xl font-bold text-ink">
          2. Layanan Sebagaimana Adanya (As-Is)
        </h2>
        <p>
          Layanan disediakan sebagaimana adanya dan sebagaimana tersedia.
          Pengelola SettleGuard AI tidak menjamin bahwa setiap klaim banding
          akan disetujui oleh pihak marketplace, ataupun bahwa layanan selalu
          bebas dari gangguan jaringan sementara.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-xl font-bold text-ink">
          3. Tanggung Jawab Pengguna
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Anda bertanggung jawab atas kebenaran dan legalitas file laporan
            serta foto yang Anda unggah.
          </li>
          <li>
            Anda wajib memeriksa kembali seluruh angka pada draf Surat Klaim,
            Surat Pernyataan Pajak, dan Daftar Harga Baru sebelum mengirim atau
            menerapkannya.
          </li>
          <li>
            Dilarang mengunggah file berbahaya, spam, atau menggunakan layanan
            untuk mengganggu ketersediaan sistem bagi pengguna lain.
          </li>
        </ul>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-xl font-bold text-ink">
          4. Pembatasan Tanggung Jawab
        </h2>
        <p>
          Sejauh diizinkan oleh hukum yang berlaku, Pengelola SettleGuard AI
          tidak bertanggung jawab atas kerugian langsung maupun tidak langsung
          (termasuk kehilangan keuntungan, denda pajak, atau penolakan klaim
          marketplace) yang timbul dari penggunaan hasil perhitungan tanpa
          verifikasi mandiri atau konsultasi profesional.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-xl font-bold text-ink">
          5. Kekayaan Intelektual &amp; Hukum yang Berlaku
        </h2>
        <p>
          Antarmuka, teks, dan perangkat lunak SettleGuard AI dimiliki oleh
          Pengelola SettleGuard AI. Data laporan yang Anda unggah tetap menjadi
          milik Anda. Syarat dan ketentuan ini diatur oleh hukum Republik
          Indonesia.
        </p>
      </section>
    </LegalPageShell>
  );
}
