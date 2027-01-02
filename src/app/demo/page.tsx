"use client";

import Link from "next/link";
import { useState } from "react";

export default function JuryDemo() {
  const [format, setFormat] = useState("csv");
  const [scenario, setScenario] = useState("normal");
  const [files, setFiles] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(form?: FormData) {
    setBusy(true);
    setMessage("");
    try {
      if (form) form.set("format", format);
      else setFiles([]);
      const response = await fetch(form ? "/api/v1/audits/upload" : `/api/v1/jury?format=${format}&scenario=${scenario}`, {
        method: "POST", headers: form ? { "X-Jury": "1" } : {}, body: form,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setMessage(response.status === 429 ? "Batas demo tercapai. Coba lagi nanti." :
          data?.error || "Gunakan jendela privat tanpa akun toko. Periksa konfigurasi demo.");
      } else if (!form) setFiles(data);
      else if (data.reconciliation) {
        const row = data.reconciliation.differences[0];
        setMessage(`Perlu verifikasi • Pencairan baris ${row.release}. Seharusnya Rp${row.expected}, diterima Rp${row.payout}, selisih Rp${row.payoutDelta}. Audit tidak dibuat. Pilih contoh lain untuk lanjut.`);
        setFiles([]);
      } else if (data.thread_id) location.assign("/workspace/" + encodeURIComponent(data.thread_id));
    } catch { setMessage("Koneksi terputus. Buat paket baru dan coba lagi."); }
    finally { setBusy(false); }
  }

  const style = "rounded-xl border border-charcoal px-4 py-3";
  return <main className="mx-auto max-w-2xl space-y-6 px-5 py-12">
    <Link href="/" className="underline">← Beranda</Link>
    <h1 className="text-4xl font-extrabold">Coba Demo</h1>
    <p>Tanpa login • Sesi 15 menit. Hanya unggah pasangan berkas sintetis dari halaman ini tanpa perubahan. Jangan gunakan informasi pribadi atau laporan toko.</p>
    <p>Simulasi dua pesanan Shopee, omzet sebelumnya Rp0 dan target margin 20%. Tanpa layanan AI eksternal.</p>
    <fieldset disabled={busy} className="flex flex-wrap gap-3">
      <select aria-label="Contoh" className={style} value={scenario} onChange={e => { setFiles([]); setScenario(e.target.value); setMessage(""); }}>
        <option value="normal">Normal</option><option value="return">Retur COD</option><option value="gap">Selisih pencairan</option>
      </select>
      <select aria-label="Format" className={style} value={format} onChange={e => { setFiles([]); setFormat(e.target.value); }}>
        {["csv","xlsx","tsv"].map(f => <option value={f} key={f}>{f.toUpperCase()}</option>)}
      </select>
      <button className={style + " bg-lime font-bold"} onClick={() => run()}>Buat paket</button>
    </fieldset>
    {files.length > 0 && <form key={files[0]} className="space-y-5" onSubmit={e => { e.preventDefault(); run(new FormData(e.currentTarget)); }}>
      <h2 className="text-xl font-bold">Unduh kedua berkas, lalu unggah kembali</h2>
      {files.map((file, i) => {
        const label = i ? "pencairan" : "pesanan";
        return <div className="space-y-2" key={label}>
          <a className="font-bold underline" download={label + "." + format} href={"data:application/octet-stream;base64," + file}>Unduh {label}</a>
          <input aria-label={"Unggah " + label} className="block w-full" required type="file" name={i ? "release_file" : "file"} accept={"." + format}/>
        </div>;
      })}
      <button disabled={busy} className={style + " bg-charcoal text-white"}>Unggah dan periksa</button>
    </form>}
    <p role="status">{busy ? "Memproses…" : message}</p>
    <Link className="underline" href="/workspace">Masuk sebagai merchant atau pilih contoh cepat</Link>
  </main>;
}
