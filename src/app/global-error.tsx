"use client";

export default function GlobalFatalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="id">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          backgroundColor: "#F7F5EE",
          color: "#18181B",
          fontFamily: "system-ui, -apple-system, sans-serif",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
        }}
      >
        <main style={{ maxWidth: "560px", width: "100%" }}>
          <p
            style={{
              fontSize: "12px",
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              color: "#B91C1C",
              marginBottom: "12px",
            }}
          >
            Terjadi Kendala Aplikasi
          </p>
          <h1
            style={{
              fontSize: "30px",
              lineHeight: 1.15,
              fontWeight: 800,
              margin: "0 0 12px 0",
            }}
          >
            Aplikasi perlu dimuat ulang
          </h1>
          <p
            style={{
              fontSize: "15px",
              lineHeight: 1.6,
              color: "#595852",
              margin: "0 0 24px 0",
            }}
          >
            Terjadi gangguan tak terduga pada tampilan. Tenang, data pengecekan
            yang sudah tersimpan tetap aman.
          </p>

          <ol
            style={{
              paddingLeft: "20px",
              margin: "0 0 28px 0",
              borderTop: "1px solid #DDD8CA",
              borderBottom: "1px solid #DDD8CA",
              paddingTop: "16px",
              paddingBottom: "16px",
              fontSize: "14px",
              lineHeight: 1.7,
              color: "#232323",
            }}
          >
            <li>Tekan tombol Muat Ulang di bawah ini.</li>
            <li>Periksa koneksi internet Anda lalu coba buka kembali.</li>
            <li>
              Jika masih muncul, tutup tab ini dan buka ulang halaman utama.
            </li>
          </ol>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
            <button
              type="button"
              onClick={() => reset()}
              style={{
                minHeight: "48px",
                padding: "0 24px",
                borderRadius: "9999px",
                border: "none",
                backgroundColor: "#E2FA84",
                color: "#18181B",
                fontWeight: 700,
                fontSize: "14px",
                cursor: "pointer",
              }}
            >
              Muat Ulang
            </button>
            <button
              type="button"
              onClick={() => {
                window.location.assign("/");
              }}
              style={{
                minHeight: "48px",
                padding: "0 24px",
                borderRadius: "9999px",
                border: "1px solid #232323",
                backgroundColor: "#FFFFFF",
                color: "#18181B",
                fontWeight: 600,
                fontSize: "14px",
                cursor: "pointer",
              }}
            >
              Kembali ke Beranda
            </button>
          </div>

          {error.digest && (
            <p
              style={{
                marginTop: "20px",
                fontSize: "12px",
                color: "#595852",
                fontFamily: "ui-monospace, monospace",
              }}
            >
              Kode rujukan: {error.digest}
            </p>
          )}
        </main>
      </body>
    </html>
  );
}
