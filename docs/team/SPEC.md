## Problem Statement

Penjual perlu mengetahui mengapa pencairan berbeda dari perkiraan, transaksi mana yang perlu diperiksa dan apa akibat persetujuan. Tim membutuhkan satu spesifikasi, bukti yang dapat diulang dan pembagian kerja yang menjaga kendali manusia.

## Solution

SettleGuard memisahkan demo sintetis tanpa login dari pemrosesan laporan merchant. Agen memilih pemeriksaan terbatas, menghubungkan Audit Finding dengan Settlement Transaction, lalu berhenti pada HITL Gate. GitHub Issues menyimpan penugasan dan bukti. README_IMPROVEMENT tetap acuan utama. Keputusan produk berikut merupakan target, bukan klaim fitur tersedia.

## User Stories

1. As a judge, I want an instant synthetic Settlement Batch, so that I can evaluate the workflow without credentials.
2. As a merchant, I want Google or verified email sign-in and password recovery, so that my reports remain private.
3. As an owner, I want a separate Store Context per store, so that records remain isolated.
4. As an owner, I want scoped Owner, Accountant and Viewer roles, so that only authorized reviewers commit decisions.
5. As an owner, I want retention controls and deletion, so that stored information serves a limited purpose.
6. As a judge, I want expiring synthetic sessions, so that another visitor cannot inherit my work.
7. As a merchant, I want explicit objectives, so that investigations answer my question.
8. As a merchant, I want a reviewable plan, so that I can change or cancel it.
9. As an investigator, I want bounded read-only follow-ups, so that related discrepancies can be examined safely.
10. As a seller, I want clarification when cost data is missing, so that I decide whether to accept an estimate.
11. As a seller, I want to supply missing Shipping Evidence, so that inconclusive results can be reconsidered.
12. As a reviewer, I want transaction references, original and expected amounts, so that I can reproduce differences.
13. As an accountant, I want dated rules and eligibility evidence, so that historical results remain explainable.
14. As a reviewer, I want numerical and semantic checks, so that invented claims stay out of verified results.
15. As a seller, I want separate verified, suspected, inconclusive, dismissed and resolved states, so that uncertainty remains visible.
16. As a seller, I want real stages, tool results and fallback explanations, so that I know what ran.
17. As an owner, I want a budget for calls, time, tokens and retries, so that additional spending needs consent.
18. As a reviewer, I want the exact proposal version, evidence and consequences, so that I can approve, edit or reject it.
19. As a reviewer, I want safe recovery after refresh, so that decisions and exports occur once.
20. As an auditor, I want a verifiable Audit Chain, so that I can detect inconsistent records.
21. As a merchant, I want a dashboard separating exposure and confirmed recovery, so that I can inspect each amount.
22. As a merchant, I want a synchronized Agent Core and 2D Lite, so that progress remains usable on my device.
23. As a merchant, I want follow-up questions grounded in the current Settlement Batch, so that I can examine individual transactions.
24. As a merchant, I want isolated what-if simulations, so that I can test margin changes without mutating records.
25. As a merchant, I want comparisons between compatible periods, so that I can detect recurring issues.
26. As a merchant, I want dispute progress and repayment evidence, so that I can distinguish pending, rejected, partial and full recovery.
27. As a merchant, I want a downloadable report with rule versions and decisions, so that I can share reviewed results.
28. As a merchant, I want official Shopee and TikTok adapters with CSV/XLSX alternatives, so that I can choose a supported integration.
29. As an owner, I want an execution preview, approval and receipt, so that no external action occurs silently.
30. As a judge, I want guided leakage, shipping and profit recovery scenarios, so that I can inspect real execution.
31. As a user, I want Indonesian by default, optional English, accessible navigation and reduced motion, so that I can operate the workspace comfortably.
32. As a merchant, I want deletable structured store memory, so that relevant context survives without indiscriminate transcript retention.
33. As a teammate, I want one accountable owner and reproducible checks per issue, so that everyone can explain their contribution.
34. As a release reviewer, I want documented review of high and critical advisories, so that unresolved risk cannot silently pass a release gate.

## Implementation Decisions

- Pertahankan Next.js, LangGraph tujuh node, dua fase SSE, PostgresSaver, IDR bulat dan basis points. Ikuti ADR 0001–0005. Perluas ADR 0004 khusus merchant melalui ADR baru sebelum mengaktifkan autentikasi produksi.
- Demo publik memakai preset sintetis, cookie sesi privat dan batas waktu. Akses privat perlu identitas terverifikasi dan keanggotaan toko di server. Owner menyetujui, Accountant menyiapkan, Viewer membaca. Riwayat penjual menunggu uji isolasi lintas toko.
- Rashqa membekukan kontrak akses, skema, event dan provenance terlebih dahulu. Arsa menentukan struktur bukti dan dasar nominal. Fagian mengonsumsi kontrak yang telah direview. Kunci keputusan mengikat aktor, operasi, sumber daya, versi dan isi.
- Pemeriksaan deterministik berwenang atas angka. Provider eksternal memberi estimasi dengan sumber, waktu, batas percobaan dan fallback. Setiap perubahan aturan mempertahankan versi lama. Hanya pengembalian tervalidasi dihitung sebagai pemulihan.
- Validasi lokal dan CI memakai PostgreSQL sementara, fixture sintetis, tanpa kunci produksi atau API live. Rilis memerlukan keputusan manusia tersendiri.

## Testing Decisions

Gunakan perilaku di batas tertinggi yang bisa direproduksi. Uji HTTP dari pembuatan Settlement Batch sampai SSE, keputusan, unduhan, verifikasi dan pemulihan dengan dua sesi dan PostgreSQL lokal. Uji efek dan penolakan, bukan urutan panggilan privat. Gunakan pola suite HITL, Audit Chain, aturan dan verifier yang ada. Uji tabel batas numerik di fungsi murni. Fagian menjalankan alur browser desktop dan ponsel dengan bukti tanpa data penjual. Rashqa menguji kegagalan provider dan transaksi. Setiap pemilik mempertahankan unit test miliknya.

## Out of Scope

ERP, tindakan finansial tanpa persetujuan, akun produksi untuk pengujian, formula hukum tanpa validasi, auto-merge dan deployment otomatis. Fitur lanjutan di atas tidak menjadi janji freeze.

## Further Notes

Freeze internal 5 Januari 2027 WIB. Preliminary 6 Januari 2027. Hanya P0 yang telah lolos uji dan review masuk kandidat demo. P1/P2 dilanjutkan sesudah freeze. GitHub Issues mencatat pekerjaan tersisa. Peta tugas memisahkan bukti lokal dari main.
