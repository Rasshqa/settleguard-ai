# Batas arsitektur yang dituju

Landing dan dokumen publik dapat dibaca tanpa akun. Demo menerima preset sintetis, mengikat batch ke sesi server dan memeriksa kepemilikan pada SSR, state, stream, log, verifikasi, keputusan dan unduhan. Merchant memerlukan identitas terverifikasi, keanggotaan toko dan peran. Tunda histori sampai pengujian lintas tenant berhasil.

Rashqa mengendalikan schema, transaksi dan checkpoint. Arsa memasok angka integer IDR, basis points, versi aturan, transaksi rujukan dan status bukti. Agen memakai alat yang diizinkan dengan batas waktu dan biaya. Simpan sumber, waktu, korelasi serta status fallback. Draf harus lolos verifier atau kembali ke template deterministik.

Ikat keputusan ke versi dan hash proposal. Kunci batch, simpan keputusan, efek dan log secara atomik. Pulihkan checkpoint setelah commit tanpa mengulang efek. Fagian merender event server, membedakan potensi dari hasil terverifikasi dan menguji jalur gagal. Tidak ada tindakan eksternal otomatis. Lihat [kontrak keputusan](team/SPEC.md).
