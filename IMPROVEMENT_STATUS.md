# Status requirement

Snapshot Phase 0. Bukti lokal mencakup pekerjaan yang belum digabung. DONE lokal tidak menjamin tersedia di main. [Tiket dan tanggal](docs/team/TASK_MAP.md) memisahkan pekerjaan tersisa dari hasil yang sudah ada.

| § | Status | Bukti dan sisa pekerjaan |
|---|---|---|
| 0 | IN_PROGRESS | Batas di SPEC, pembatasan preset #2 |
| 1.1–1.4 | IN_PROGRESS | Inventaris, worktree terpisah dan aturan AGENTS. Review berlanjut |
| 2.1–2.3 | DONE | architecture-current dan IMPROVEMENT_REPORT |
| 3.1 | IN_PROGRESS | session.ts lokal dan tes dua konteks. Integrasi #2 dan tenant #16 |
| 3.2 | DONE | Lokal proposal berversi, HitlReviewDrawer dan workflow.test.ts untuk edit, replay, konflik. Integrasi #5 dan QA #10 |
| 3.3 | IN_PROGRESS | graph.ts memanggil alat tetap. Validasi izin #6 |
| 4.1 | IN_PROGRESS | audit-rules.test.ts, matriks batas #3 |
| 4.2 | BLOCKED | Simulasi aturan, penerapan perlu sumber dan review #7 |
| 4.3 | IN_PROGRESS | Margin di audit-rules.ts, SKU ambigu #3 |
| 4.4 | IN_PROGRESS | persist-audit dan hitl-idempotency, rollback #5 dan idempotensi upload #15 |
| 4.5 | DONE | Lokal hash-chain.ts dan sembilan tes, tanpa jaminan terhadap perubahan seluruh DB oleh administrator |
| 5.1 | IN_PROGRESS | Finding.details dan PDF lokal, data tidak lengkap #8 |
| 5.2 | DONE | Lokal verifier.ts dan 20 tes, batas berlaku pada draf mesin |
| 5.3 | IN_PROGRESS | Fallback tools, provenance dan kegagalan #6 |
| 6.1 | IN_PROGRESS | Rencana kondisional lokal, batas investigasi #18 |
| 6.2 | IN_PROGRESS | Tujuh node dan checkpoint, rekonsiliasi #5 |
| 6.3 | IN_PROGRESS | Stream dan LiveAgentConsole, reconnect #9 dan #10 |
| 6.4 | IN_PROGRESS | Uji checkpoint tertunda lokal, pembatalan #19 |
| 7.1 | IN_PROGRESS | FindingsAndRadarView, rekonsiliasi drill-down #11 |
| 7.2 | BLOCKED | Belum ada bukti tenant. #17 menunggu #16 |
| 7.3 | IN_PROGRESS | Chromium emulasi lokal, keyboard dan Lite #4 |
| 8.1 | IN_PROGRESS | upload-validation, batas CPU #14 |
| 8.2 | IN_PROGRESS | 78 tes baseline, cakupan per owner dan E2E #12 |
| 8.3 | IN_PROGRESS | Fallback lokal, simulasi outage #6 dan #15 |
| 8.4 | IN_PROGRESS | Verify #1, dependensi [#26](docs/team/DEPENDENCIES.md), [preflight baca-saja #13](docs/team/DB_PREFLIGHT.md) dan regresi tests/db-preflight.test.ts. Review target akhir menunggu #7 dan #12. |
| 8.5 | DONE | Demo sintetis lokal, CSV dan unduhan. Bukti juri tambahan #12 |
| 9.1 | IN_PROGRESS | Error API #9. [Upload](src/app/api/v1/audits/upload/route.ts) #13 membatasi log 500 ke kategori, ID dan SQLSTATE yang dikenal. [Tes sintetis](tests/upload-diagnostics.test.ts) mencakup skema, koneksi, timeout dan kode asing. |
| 9.2 | IN_PROGRESS | run_id lokal, korelasi event #9. Header X-Correlation-ID menghubungkan respons 500 upload dengan log server #13. Korelasi lintas tahap masih terbuka. |
| 9.3 | IN_PROGRESS | .env.example dan CI lokal tanpa provider. Batas publik #2 |
| 9.4 | IN_PROGRESS | Referensi batch dan rule, provenance #6 dan #8 |
| 10–11 | IN_PROGRESS | Urutan TASK_MAP dan keputusan freeze #13 |
| 12–13 | DONE | Laporan snapshot, arsitektur dan tracker tersedia. Review rilis terpisah |
| Konektor merchant | NOT_STARTED | Eksekusi eksternal ditunda #21 |

## Pemeriksaan pra-freeze #13

[Uji ulang setelah #39](docs/team/FREEZE.md#uji-ulang-setelah-39) mencakup tiga alur dari tombol demo sampai verifikasi rantai audit melalui [runner Chromium](tests/e2e/README.md). Keputusan rilis BLOCKED sampai #7 dan #12 diterima, integrasi akhir diuji ulang dan Rashqa memberi persetujuan.
