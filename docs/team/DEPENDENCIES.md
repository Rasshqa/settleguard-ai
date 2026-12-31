# Pemeriksaan dependensi #26

Basis kerja adalah commit 368283a dari PR #23. Angka berikut berasal dari lockfile, sehingga audit baru dapat berubah ketika registri menerima advisory baru.

| Pemeriksaan | Critical | High | Moderate |
|---|---:|---:|---:|
| npm audit sebelum perubahan | 2 | 6 | 8 |
| npm audit setelah perubahan | 0 | 1 | 0 |
| npm audit --omit=dev setelah perubahan | 0 | 1 | 0 |

Kedua audit pada revisi #26 tetap mengembalikan exit code 1. Temuan high yang tersisa berada di xlsx. npm tidak menyediakan perbaikan otomatis. Arsa memegang parser pada #14. Rashqa harus meninjau usulan perubahan dependensi bersama Arsa sebelum rilis. Hasil audit ini belum memberi persetujuan risiko pada #13.

## Perubahan yang perlu direview

- Vitest 4.1.12 tidak lagi menarik tinypool pada lockfile ini. Konfigurasi .mts mempertahankan pembatasan database lokal dan provider kosong.
- LangGraph 1.8.2, Core 1.5.7, PostgresSaver 1.3.0, Google GenAI 2.3.12 dan Zod 4.6.7 diperbarui bersama. Periksa perubahan transisi checkpoint sebelum integrasi ke main.
- Override khusus Next.js menyamakan PostCSS dengan 8.5.35 yang dipakai toolchain CSS. Tinjau kembali override saat upgrade Next.js. npm ls postcss harus menunjukkan versi yang benar-benar terpasang pada Next.js.
- Parser, aturan keuangan dan UI tidak berubah. Tidak ada pengujian API provider live.

## Cara mengulang pemeriksaan

Gunakan [setup lokal](../../CONTRIBUTING.md) dan database PostgreSQL sementara yang kosong. Pastikan shell menunjuk ke database lokal sebelum migrasi. Jalankan npm ci, npm ls --all, npm run db:migrate, npm run typecheck, npm run lint, npm test dan npm run build. Jalankan kedua audit pada tabel di atas dan periksa daftar paket yang tersisa.

Tes runtime-checkpoint menghentikan graph sintetis, menyusun ulang graph dan saver, lalu memeriksa data dan keputusan setelah resume. Dalam pengujian terpisah, graph lama berhenti dengan nilai 17.300. Setelah migrasi lokal, graph baru memulihkan thread yang sama, menerima APPROVED dan berakhir dengan nilai utuh. Ini hanya membuktikan jalur sintetis tersebut. Sebelum rilis, validasi checkpoint representatif di lingkungan staging dan periksa kompatibilitas rollback. Jangan menjalankan migrasi produksi sebagai bagian dari pengujian.

## Pembaruan #13

Kandidat freeze mengganti xlsx 0.18.5 dengan arsip resmi SheetJS CE 0.20.3. [Asal dan lisensi](../../vendor/README.md) serta pengujian workbook tersedia di repo. Pada lockfile ini, npm audit dan npm audit --omit=dev keduanya mengembalikan 0 temuan. Paket lokal harus dipantau terpisah. Tidak ada perubahan pada batas akses unggahan publik.
