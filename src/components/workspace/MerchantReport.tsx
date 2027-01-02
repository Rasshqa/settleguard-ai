"use client";

import { pastedReport, reportSource } from "@/lib/upload/report-source";
import type { Reconciliation } from "@/lib/upload/paired";
import ReconciliationPreview from "./ReconciliationPreview";
import PayoutCheck from "./PayoutCheck";
import ReportFile from "./ReportFile";

import { useEffect, useState } from "react";

type Store = { id: string; name: string; role: "Owner" | "Accountant" | "Viewer" };
const field = "block mt-1 w-full rounded-xl border border-charcoal/30 bg-white p-3 font-normal";
const button = "rounded-full bg-lime px-6 py-3 font-bold text-ink disabled:opacity-50";

async function post(path: string, body: object) {
  return fetch("/api/v1/" + path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}

function ReportDownloads() {
  const [seed, setSeed] = useState("1");
  const valid = /^[1-9]\d{0,3}$/.test(seed);
  const links = (example: boolean) => (
    <div className="flex flex-wrap gap-4">
      {["csv", "xlsx"].map(format => (
        <a className="py-2 font-semibold text-lime underline" key={format} download
          href={"/api/v1/reports/sample?format=" + format + (example ? "&seed=" + seed : "")}>
          {example ? "Unduh contoh" : "Unduh templat"} {format.toUpperCase()}
        </a>
      ))}
    </div>
  );
  return (
    <section className="space-y-2 rounded-2xl bg-white/10 p-4 text-sm">
      <h3 className="text-lg font-bold">Siapkan laporan</h3>
      {links(false)}
      <p>Untuk mencoba tanpa data pribadi, pilih nomor contoh berbeda. Unduh file lalu unggah sendiri di bawah.</p>
      <label className="block">Nomor contoh (1–9999)
        <input className={field + " max-w-36 text-ink"} inputMode="numeric" maxLength={4}
          value={seed} onChange={event => setSeed(event.target.value)} />
      </label>
      {valid ? <>
        <p>Contoh {seed} · {Number(seed) % 2 ? "Shopee" : "TikTok Shop"} · Omzet sebelumnya Rp499.900.000 (isi 499900000) · Target margin 15%</p>
        {links(true)}
      </> : <p role="alert">Pilih angka 1 sampai 9999 tanpa nol di depan.</p>}
    </section>
  );
}

function ManualPhoto() {
  const [preview, setPreview] = useState("");
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  return <fieldset className="space-y-2">
    <legend>Bukti ongkir atau retur (opsional)</legend>
    <p>Satu JPEG atau PNG hingga 1 MB dan 16 megapiksel. Tutupi data pribadi sebelum memilih foto.
      Anggota toko dapat melihatnya untuk tinjauan manual. Foto tidak dibaca otomatis atau mengubah hasil audit.</p>
    <label className="block">Foto bukti<input className={field + " text-ink"} type="file"
      name={preview ? "photo" : undefined} accept="image/png,image/jpeg" onChange={event => {
        const input = event.currentTarget;
        const file = input.files?.[0];
        const invalid = file && (!["image/png", "image/jpeg"].includes(file.type) || file.size > 1024 * 1024);
        input.setCustomValidity(invalid ? "Pilih JPEG atau PNG maksimal 1 MB." : "");
        if (invalid) input.reportValidity();
        setPreview(file && !invalid ? URL.createObjectURL(file) : "");
      }} /></label>
    {preview && <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="max-h-48" alt="Pratinjau foto bukti" src={preview} />
      <label className="block">ID pesanan pada foto<input className={field + " text-ink"} name="photo_order" required /></label>
    </>}
  </fieldset>;
}

export default function MerchantReport({ children, methods, googleFailed }: {
  children: React.ReactNode;
  methods: { google: boolean; email: boolean };
  googleFailed: boolean;
}) {
  const [mode, setMode] = useState<"login" | "register" | "verify">("login");
  const [verified, setVerified] = useState(false);
  const [preview, setPreview] = useState<Reconciliation>();
  const [stores, setStores] = useState<Store[] | null>(null);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(googleFailed ? "Masuk dengan Google gagal. Coba lagi atau gunakan cara masuk sebelumnya." : "");
  const store = stores?.find(item => item.id === selected);

  async function run(action: () => Promise<void>) {
    setPreview(undefined);
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error && !(err instanceof TypeError)
        ? err.message : "Koneksi bermasalah. Silakan coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  async function loadStores(signal?: AbortSignal) {
    const res = await fetch("/api/v1/stores", { cache: "no-store", signal });
    if (res.status === 401) return setStores(null);
    if (!res.ok) throw new Error("Daftar toko belum tersedia.");
    const data = await res.json();
    setStores(data.stores);
    setSelected(data.active_store_id ?? "");
  }

  useEffect(() => {
    const controller = new AbortController();
    void loadStores(controller.signal).catch(() => {
      if (!controller.signal.aborted) setError("Daftar toko belum tersedia. Muat ulang halaman.");
    }).finally(() => {
      if (!controller.signal.aborted) setBusy(false);
    });
    return () => controller.abort();
  }, []);

  async function upload(data: FormData) {
    for (const prefix of ["", "release_"]) {
      const text = data.get(prefix + "paste");
      if (typeof text === "string") {
        data.set(prefix + "file", pastedReport(text));
        data.set(prefix + "paste", "1");
      }
    }
    const file = data.get("file");
    if (!(file instanceof File) || !file.size || file.size > 2 * 1024 * 1024 || !reportSource(file, data.has("paste"))) {
      throw new Error("Pilih satu tabel CSV, XLSX, TSV atau TXT bertab berukuran hingga 2 MB.");
    }
    const res = await fetch("/api/v1/audits/upload", {
      method: "POST", headers: { "X-Store-Id": selected }, body: data,
    });
    if (res.status === 403) {
      await loadStores();
      throw new Error("Akses berubah. Masuk atau pilih kembali toko Anda.");
    }
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || "Unggahan gagal.");
    if (result.reconciliation) return setPreview(result.reconciliation);
    // A full navigation discards workspace data cached for a previous account.
    window.location.assign("/workspace/" + encodeURIComponent(result.thread_id));
  }

  return <>
    <section aria-labelledby="merchant-title" className="space-y-5 rounded-3xl bg-charcoal p-6 text-white sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="merchant-title" className="text-2xl font-extrabold">{stores ? "Laporan toko" : "Masuk sebagai merchant"}</h2>
        {stores && <button type="button" disabled={busy} className="underline" onClick={() => void run(async () => {
          if (!(await post("auth", { action: "logout" })).ok) throw new Error("Gagal keluar.");
          window.location.replace("/workspace");
        })}>Keluar</button>}
      </div>
      {!stores ? (
        <div className="space-y-4">
          {methods.google && <button type="button" className={button} disabled={busy} onClick={() => void run(async () => {
            const res = await post("auth/google", {});
            if (!res.ok) throw new Error("Google belum tersedia. Coba lagi nanti.");
            const url = new URL((await res.json()).url);
            if (url.origin !== "https://accounts.google.com") throw new Error("Tujuan masuk tidak valid.");
            window.location.assign(url.href);
          })}>Daftar atau masuk dengan Google</button>}
          {!methods.google && !methods.email && <p>Akses merchant belum tersedia. Anda tetap bisa mencoba laporan contoh.</p>}
          {methods.email && <>
            {verified && <p role="status">Email terverifikasi. Masuk dengan email dan kata sandi baru Anda.</p>}
            {mode === "verify" && <p>Jika pendaftaran tersedia, periksa kotak masuk Anda. Tempel kode 64 karakter dalam 15 menit dan buat kata sandi minimal 15 karakter.</p>}
            <form key={mode} method="post" onSubmit={event => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              void run(async () => {
                const res = await post("auth", { action: mode, ...Object.fromEntries(data) });
                if (res.status === 429) throw new Error("Terlalu banyak percobaan. Silakan coba lagi nanti.");
                if (!res.ok) throw new Error(res.status === 401 ? "Periksa email dan kata sandi." :
                  mode === "verify" && res.status === 400 ? "Kode tidak valid atau kedaluwarsa. Minta kode baru dengan mendaftar lagi." :
                  "Permintaan belum berhasil. Coba lagi nanti.");
                if (mode === "register") setMode("verify");
                else if (mode === "verify") {
                  setVerified(true);
                  setMode("login");
                } else {
                  setVerified(false);
                  await loadStores();
                }
              });
            }}>
              <fieldset disabled={busy} className="grid items-end gap-4 sm:grid-cols-[1fr_1fr_auto]">
                {mode === "verify" ?
                  <label>Kode verifikasi<input required type="password" autoComplete="one-time-code" name="token" pattern="[a-f0-9]{64}" className={field + " text-ink"} /></label> :
                  <label>Email<input required type="email" autoComplete="username" name="email" maxLength={254} className={field + " text-ink"} /></label>}
                {mode !== "register" && <label>Kata sandi<input required type="password" name="password"
                  autoComplete={mode === "verify" ? "new-password" : "current-password"} minLength={15} maxLength={128} className={field + " text-ink"} /></label>}
                <button className={button}>{mode === "login" ? "Masuk" : mode === "register" ? "Kirim kode" : "Verifikasi email"}</button>
              </fieldset>
            </form>
            <div className="flex flex-wrap gap-4">
              {(["login", "register", "verify"] as const).filter(item => item !== mode).map(item => (
                <button key={item} type="button" className="underline" disabled={busy} onClick={() => {
                  setMode(item);
                  setError("");
                  setVerified(false);
                }}>{item === "login" ? "Kembali ke login" : item === "register" ? "Daftar dengan email" : "Sudah punya kode"}</button>
              ))}
            </div>
          </>}
        </div>
      ) : !stores.length ? (
        <form className="space-y-4" onSubmit={event => {
          event.preventDefault();
          const name = String(new FormData(event.currentTarget).get("name") ?? "").trim();
          void run(async () => {
            if (!name) throw new Error("Isi nama toko.");
            const res = await post("stores", { action: "create", name });
            if (res.status === 401) {
              setStores(null);
              throw new Error("Sesi berakhir. Silakan masuk kembali.");
            }
            if (!res.ok) throw new Error("Toko belum dibuat. Periksa nama toko lalu coba lagi.");
            await loadStores();
          });
        }}>
          <h3 className="text-lg font-bold">Buat toko pertama</h3>
          <p>Anda akan menjadi Owner toko baru. Untuk bergabung dengan toko yang sudah ada, minta akses kepada pemiliknya.</p>
          <label className="block">Nama toko
            <input className={field + " text-ink"} name="name" required maxLength={128}
              disabled={busy} autoComplete="off" placeholder="Kedai Contoh" />
          </label>
          <p className="text-sm">Gunakan nama contoh untuk simulasi. Jangan masukkan identitas pribadi atau nomor pajak.</p>
          <button className={button} disabled={busy}>{busy ? "Membuat toko…" : "Buat toko"}</button>
        </form>
      ) : (

        <>
          <label className="block">Pilih toko
            <select className={field + " text-ink"} disabled={busy} value={selected} onChange={event => {
              const id = event.target.value;
              setSelected("");
              void run(async () => {
                const res = await post("stores", { action: "select", store_id: id });
                if (!res.ok) {
                  await loadStores();
                  throw new Error("Gagal memilih toko. Periksa akses Anda.");
                }
                setSelected(id);
              });
            }}>
              <option value="" disabled>Pilih toko Anda</option>
              {stores.map(item => <option key={item.id} value={item.id}>{item.name} · {item.role}</option>)}
            </select>
          </label>
          {store && <a className="block font-bold text-lime underline" href={"/workspace/history?store=" + store.id}>Riwayat audit toko</a>}
          {store?.role === "Viewer" ? <p>Viewer hanya dapat melihat laporan. Hubungi Owner atau Accountant untuk mengunggah.</p> :
            store && <div key={selected} className="space-y-5">
            <PayoutCheck store={selected} />
            <ReportDownloads />
            <form onChange={() => setPreview(undefined)} onSubmit={event => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              void run(() => upload(data));
            }}>
              <fieldset disabled={busy} className="min-w-0 space-y-4">
              <h3 className="text-lg font-bold">Periksa laporan toko</h3>
              <p className="text-sm">Satu marketplace dan satu tahun per file. Maksimal 200 transaksi dan 2 MB. Untuk satu file, siapkan 16 kolom sesuai templat di CSV, TSV, TXT bertab (UTF-8) atau satu lembar detail XLSX. Jika namanya berbeda, cocokkan kolom setelah memilih file. Untuk Excel, simpan ID pesanan sebagai teks dan letakkan judul kolom di 16 baris pertama. Isi tanggal YYYY-MM-DD dan HPP total tiap pesanan (cogs_idr) lebih dari nol. Tulis Rupiah bulat tanpa pemisah.</p>
              <label className="block">Marketplace
                <select name="marketplace" required defaultValue="" className={field + " text-ink"}>
                  <option disabled value="">Pilih sumber laporan</option>
                  <option value="shopee">Shopee</option>
                  <option value="tiktok_shop">TikTok Shop</option>
                </select>
              </label>
              <label className="block">Omzet sebelum laporan (Rp)
                <input name="ytd_prior_revenue_idr" className={field + " text-ink"} required inputMode="numeric"
                  pattern="[0-9]{1,15}" maxLength={15} aria-describedby="prior-note" />
              </label>
              <p id="prior-note" className="text-sm">Jumlahkan omzet semua kanal sejak 1 Januari tahun laporan sampai sebelum periode file. Isi 0 hanya jika belum ada omzet.</p>
              <label className="block">Target margin (%)
                <input name="margin_percent" type="number" min="1" max="95" required className={field + " text-ink"} />
              </label>
              <p className="text-sm">Hasil pajak dan margin adalah simulasi berdasarkan data yang Anda isi. Profil pajak belum diverifikasi. Jangan masukkan identitas pribadi.</p>
              <ManualPhoto />
              <ReportFile busy={busy} />
              </fieldset>
            </form>
            {preview && <ReconciliationPreview report={preview} />}
            </div>}
        </>
      )}
      {error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-ink">{error}</p>}
    </section>
    {!stores && !busy && children}
  </>;
}
