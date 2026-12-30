# Rashqa — Tech Lead & AI Systems Engineer

Miliki §3, 4.4, 5.2–5.3, 6, 7.2 dan 9 di server, CI, schema, integrasi dan koordinasi rilis. Pisahkan otorisasi sesi demo dari akun toko. Tahan riwayat sampai tenant teruji. Review kontrak bersama sebelum integrasi. Astra membantu implementasi dan pengujian di scope Rashqa.

## Mulai dengan [#2](https://github.com/Rasshqa/settleguard-ai/issues/2)

Integrasikan isolasi sesi dan batasi demo publik ke preset sintetis. Target 2026-12-31.

File terkait — db/schema.sql, src/lib/session.ts, src/app/api/v1/, src/app/workspace/[threadId]/page.tsx, src/lib/hitl/, tests/session*.

Uji — Dua sesi lokal, kedua preset, SSR, state, SSE, log, resolve, replay dan download. Periksa input non-preset.

Diterima bila Preset sintetis tetap berjalan. Sesi lain dan data tanpa pemilik ditolak. Input penjual publik tidak diproses. Respons privat tidak di-cache.

Periksa [dependency](../TASK_MAP.md) dan assignment sebelum bekerja. Jelaskan perubahan dengan kata sendiri dan catat bantuan AI.
