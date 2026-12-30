# Manifest GitHub Projects

BLOCKED. Akses Projects belum tersedia. [Issues](https://github.com/Rasshqa/settleguard-ai/issues) tetap aktif. [TASK_MAP](TASK_MAP.md) memuat seluruh item awal dan nilai field.

1. Pemilik akun memberi scope project melalui gh auth refresh -h github.com -s project. Jalankan gh project list --owner Rasshqa dan periksa proyek yang tertaut di repo sebelum membuat proyek baru.
2. Gunakan board SettleGuard AI dengan Status berurutan Backlog → Ready → In Progress → In Review → Done dan kolom Blocked. Owner memakai Assignees, Priority single select P0/P1/P2, Due date bertipe Date dan Dependency bertipe Text berisi URL issue.
3. Impor issue yang sudah ada satu kali berdasarkan URL. Terapkan status blocked lebih dahulu, lalu PR terbuka ke In Review, pekerjaan aktif ke In Progress, P0 tanpa hambatan ke Ready dan sisanya Backlog.
4. Aktifkan auto-add untuk repo Rasshqa/settleguard-ai dengan filter is:issue is:open. Aktifkan perubahan ke Done saat issue ditutup oleh PR merged dengan Closes, cek terpisah PR bertumpuk setelah mencapai main. Tutup sebagai selesai hanya setelah bukti diterima. Periksa manual issue yang dibuka lagi.
5. Uji satu issue dan PR nyata sampai transisi terverifikasi. Catat URL dan hasil di #1.
