"use client";

import { useEffect, useState } from "react";

type Preview = { names: string[]; message?: string; error?: string };

export default function ReportFile({ busy }: { busy: boolean }) {
  const [file, setFile] = useState<File>();
  const [name, setName] = useState("");
  const [preview, setPreview] = useState<Preview>({ names: [] });
  const excel = file && /\.xlsx$/i.test(file.name);
  useEffect(() => {
    if (!file || !excel) return;
    let active = true;
    async function inspect(report: File) {
      let names: string[] = [];
      const { sheetNames, SheetError, detailSheet, MAX_SPREADSHEET_BYTES } = await import("@/lib/upload/detail-sheet");
      try {
        if (report.size > MAX_SPREADSHEET_BYTES) throw new SheetError("Ukuran laporan maksimal 2 MB.");
        const bytes = new Uint8Array(await report.arrayBuffer());
        if (!active) return;
        names = sheetNames(bytes);
        if (!names.length) throw new SheetError("Tidak ada lembar transaksi.");
        if (!name) return setPreview({ names });
        const { rows, headerRow } = detailSheet(bytes, name);
        setPreview({ names, message: `Judul kolom di baris ${headerRow} · ${rows.length} transaksi · ID pertama ${rows[0].order_id}` });
      } catch (error) {
        if (active) setPreview({ names, error: error instanceof SheetError ? error.message : "File Excel tidak dapat dibaca." });
      }
    }
    void inspect(file).catch(() => {
      if (active) setPreview({ names: [], error: "Pratinjau gagal dimuat. Pilih ulang file." });
    });
    return () => { active = false; };
  }, [file, excel, name]);

  const field = "block mt-1 w-full rounded-xl bg-white p-3 text-ink";
  return <>
    <label className="block">File laporan
      <input className={field} type="file" required name="file" accept=".csv,.xlsx" disabled={busy}
        onChange={event => {
          setFile(event.target.files?.[0]);
          setName("");
          setPreview({ names: [] });
        }} />
    </label>
    {excel && <div className="space-y-2">
      <label className="block">Lembar detail transaksi
        <select className={field} required name="sheet_name" disabled={busy} value={name}
          onChange={event => {
            setName(event.target.value);
            setPreview({ names: preview.names });
          }}>
          <option value="" disabled>Pilih satu lembar</option>
          {preview.names.map(item => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
      {preview.error ? <p role="alert">{preview.error}</p> :
        <p role="status" className="break-all">{preview.message ?? (name || !preview.names.length
          ? "Membaca file…" : "Pilih rincian pesanan. Jangan gunakan ringkasan.")}</p>}
    </div>}
    <button className="rounded-full bg-lime px-6 py-3 font-bold text-ink disabled:opacity-50"
      disabled={busy || Boolean(excel && !preview.message)}>{busy ? "Mengunggah…" : "Unggah dan periksa"}</button>
  </>;
}
