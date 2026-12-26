import type { Metadata } from "next";
import { LegalPageShell } from "@/components/legal/LegalPageShell";

export const metadata: Metadata = {
  title: "Kebijakan Privasi | SettleGuard AI",
  description:
    "Bagaimana SettleGuard AI memproses dan melindungi data laporan toko Anda sesuai UU PDP No. 27 Tahun 2022.",
};

export default function PrivacyPage() {
  return (
    <LegalPageShell
      title="Kebijakan Privasi"
      subtitle="Penjelasan terbuka tentang data apa yang diproses, bagaimana data dipisahkan, dan hak Anda berdasarkan UU PDP No. 27 Tahun 2022."
      updatedAt="26 Desember 2026"
      activePath="/privacy"
    >
      <section className="space-y-2.5">
        <h2 className="text-xl font-bold text-ink">1. Data yang Diproses</h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            File laporan penjualan (CSV atau Excel) yang Anda unggah untuk
            dihitung selisihnya.
          </li>
          <li>
            Foto resi atau timbangan paket apabila Anda memilih melampirkannya.
          </li>
          <li>
            Profil toko yang Anda isi secara sukarela (nama toko, alamat usaha,
            omzet sebelumnya, dan persentase modal).
          </li>
          <li>
            Informasi teknis standar (seperti alamat jaringan yang disamarkan)
            hanya untuk mencegah penyalahgunaan dan menjaga stabilitas layanan.
          </li>
        </ul>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-xl font-bold text-ink">
          2. Pemisahan Data &amp; Larangan Penjualan Data
        </h2>
        <p>
          Setiap pengecekan diproses di ruang kerja tersendiri sehingga data
          toko Anda tidak digabungkan dengan laporan pengguna lain. Kami tidak
          menjual, menyewakan, atau membagikan data laporan toko Anda kepada
          pihak ketiga untuk keperluan iklan.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-xl font-bold text-ink">
          3. Data Pribadi Sensitif
        </h2>
        <p>
          Untuk menjaga privasi Anda, jangan mengunggah data yang tidak
          dibutuhkan untuk pengecekan potongan toko, seperti foto KTP, kata
          sandi, nomor kartu pembayaran, atau data pribadi pembeli yang tidak
          relevan. Anda dapat mencoba layanan menggunakan data contoh sintetis
          kapan saja.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-xl font-bold text-ink">
          4. Penyimpanan &amp; Hak Penghapusan Data
        </h2>
        <p>
          Data pengecekan disimpan agar tautan hasil pengecekan Anda tetap dapat
          dibuka kembali dan dokumen dapat diunduh ulang. Sesuai UU PDP No. 27
          Tahun 2022, Anda berhak meminta informasi, perbaikan, atau penghapusan
          data pengecekan Anda dengan mengirimkan tautan sesi terkait ke{" "}
          <a
            href="mailto:legal@settleguard.app"
            className="font-semibold text-ink underline underline-offset-4"
          >
            legal@settleguard.app
          </a>
          .
        </p>
      </section>
    </LegalPageShell>
  );
}
