# Arsa — Backend & Financial Logic Engineer

Miliki §4.1–4.3, 4.5, 5.1 dan 8.1 beserta tesnya. Gunakan sumber resmi dan fixture independen. Jangan ubah rumus tanpa bukti. Sepakati schema dan transaksi dengan Rashqa sebelum menyentuh file bersama. Serahkan kontrak angka ke Fagian.

## Mulai dengan [#3](https://github.com/Rasshqa/settleguard-ai/issues/3)

Lengkapi matriks batas IDR dan margin SKU. Target 2027-01-01.

File terkait — src/lib/rules/audit-rules.ts, tests/audit-rules.test.ts.

Uji — npm test -- audit-rules dengan fixture nol, negatif, pecahan, batas ±1, biaya kosong dan duplikasi.

Diterima bila Tabel hasil yang dihitung independen sesuai untuk ambang, retur, pembulatan dan margin. Tandai asumsi tanpa mengganti formula.

Periksa [dependency](../TASK_MAP.md) dan assignment sebelum bekerja. Jelaskan perubahan dengan kata sendiri dan catat bantuan AI.
