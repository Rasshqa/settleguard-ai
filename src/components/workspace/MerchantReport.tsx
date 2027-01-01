"use client";

import { useEffect, useState } from "react";

type Store = { id: string; name: string; role: "Owner" | "Accountant" | "Viewer" };
const field = "block mt-1 w-full rounded-xl border border-charcoal/30 bg-white p-3 font-normal";
const button = "rounded-full bg-lime px-6 py-3 font-bold text-ink disabled:opacity-50";

async function post(path: string, body: object) {
  return fetch("/api/v1/" + path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}

export default function MerchantReport({ columns, children }: { columns: string; children: React.ReactNode }) {
  const [stores, setStores] = useState<Store[] | null>(null);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const store = stores?.find(item => item.id === selected);

  async function run(action: () => Promise<void>) {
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
    const file = data.get("file");
    if (!(file instanceof File) || !file.size || file.size > 2 * 1024 * 1024 || !/\.(csv|xlsx)$/i.test(file.name)) {
      throw new Error("Pilih satu file CSV atau XLSX berukuran hingga 2 MB.");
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
        <form method="post" onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void run(async () => {
            const res = await post("auth", { action: "login", email: data.get("email"), password: data.get("password") });
            if (!res.ok) throw new Error(res.status === 401 ? "Periksa email dan kata sandi." : "Belum dapat masuk. Coba lagi nanti.");
            await loadStores();
          });
        }}>
          <fieldset disabled={busy} className="grid items-end gap-4 sm:grid-cols-[1fr_1fr_auto]">
            <label>Email<input required type="email" autoComplete="username" name="email" className={field + " text-ink"} /></label>
            <label>Kata sandi<input required type="password" name="password" autoComplete="current-password" maxLength={128} className={field + " text-ink"} /></label>
            <button className={button}>Masuk</button>
          </fieldset>
        </form>
      ) : !stores.length ? <p>Belum ada akses toko. Hubungi pemilik toko.</p> : (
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
          {store?.role === "Viewer" ? <p>Viewer hanya dapat melihat laporan. Hubungi Owner atau Accountant untuk mengunggah.</p> :
            store && <form key={selected} className="space-y-4" onSubmit={event => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              void run(() => upload(data));
            }}>
              <p className="text-sm">Gunakan <a className="text-lime underline" download="laporan.csv" href={"data:text/csv;charset=utf-8," + encodeURIComponent(columns + "\r\n")}>templat CSV</a> atau kolom yang sama di sheet pertama XLSX. Maksimal 200 transaksi dan 2 MB. Isi Rupiah bulat tanpa pemisah dan tanggal YYYY-MM-DD. Omzet sebelum laporan diasumsikan Rp0.</p>
              <label className="block">File laporan<input className={field + " text-ink"} type="file" required name="file" accept=".csv,.xlsx" disabled={busy} /></label>
              <button className={button} disabled={busy}>{busy ? "Mengunggah…" : "Unggah dan periksa"}</button>
            </form>}
        </>
      )}
      {error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-ink">{error}</p>}
    </section>
    {!stores && children}
  </>;
}
