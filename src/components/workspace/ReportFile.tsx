"use client";

import { useEffect, useState } from "react";

import { pastedReport, reportSource } from "@/lib/upload/report-source";
import { CANONICAL_HEADERS, fieldLabel, suggestions, ORDER_FIELDS, RELEASE_FIELDS } from "@/lib/upload/columns";

type Preview = { headers?: string[]; sample?: unknown[]; names: string[]; message?: string; error?: string };

export default function ReportFile({ busy }: { busy: boolean }) {
  const [pair, setPair] = useState(false);
  const [ordersReady, setOrdersReady] = useState(false);
  const [releaseReady, setReleaseReady] = useState(false);
  return <>
    <label className="block"><input type="checkbox" name="pair" value="1" disabled={busy} checked={pair}
      onChange={e => { setOrdersReady(false); setReleaseReady(false); setPair(e.target.checked); }} /> Pesanan dan pencairan terpisah</label>
    {pair ? <>
      <p>Gunakan dua laporan dari toko aktif dengan ID pesanan dan SKU teks yang sama persis.
        Satu SKU dan satu pencairan penuh berstatus RELEASED per pesanan. Jika bruto atau dana bersih berbeda,
        Anda dapat meninjau selisih sebelum audit. Total unggahan termasuk formulir harus di bawah 4 MB.</p>
      <Source busy={busy} mode="orders" ready={setOrdersReady} />
      <Source busy={busy} mode="release" ready={setReleaseReady} />
    </> : <Source busy={busy} mode="single" ready={setOrdersReady} />}
    <button className="rounded-full bg-lime px-6 py-3 font-bold text-ink disabled:opacity-50"
      disabled={busy || !ordersReady || (pair && !releaseReady)}>{busy ? "Mengunggah…" : "Unggah dan periksa"}</button>
  </>;
}

function Source({ busy, mode, ready }: { busy: boolean; mode: "orders" | "release" | "single"; ready: (ok: boolean) => void }) {
  const prefix = mode === "release" ? "release_" : "";
  const fields = mode === "orders" ? ORDER_FIELDS : mode === "release" ? RELEASE_FIELDS : CANONICAL_HEADERS;
  const [paste, setPaste] = useState(false);
  const kind = mode === "single" ? "laporan" : mode === "orders" ? "pesanan" : "pencairan";
  function changeFile(next?: File) {
    ready(false);
    setFile(next);
    setName("");
    setPreview({ names: [] });
  }
  const [file, setFile] = useState<File>();
  const [name, setName] = useState("");
  const [preview, setPreview] = useState<Preview>({ names: [] });
  const [mapping, setMapping] = useState<string[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const valid = mapping.every(Boolean) && new Set(mapping).size === fields.length;
  useEffect(() => {
    ready(Boolean(preview.message && (!preview.headers || (valid && confirmed))));
  }, [ready, preview, valid, confirmed]);
  const excel = file && /\.xlsx$/i.test(file.name);
  useEffect(() => {
    if (!file) return;
    let active = true;
    async function inspect(report: File) {
      let names: string[] = [];
      const { sheetNames, SheetError, reportTable, MAX_SPREADSHEET_BYTES } = await import("@/lib/upload/detail-sheet");
      try {
        const source = reportSource(report, paste);
        if (!source) throw new SheetError("Gunakan CSV, XLSX, TSV atau TXT bertab.");
        if (report.size > MAX_SPREADSHEET_BYTES) throw new SheetError("Ukuran laporan maksimal 2 MB.");
        const bytes = new Uint8Array(await report.arrayBuffer());
        if (!active) return;
        if (excel) {
          names = sheetNames(bytes);
          if (!names.length) throw new SheetError("Tidak ada lembar transaksi.");
          if (!name) return setPreview({ names });
        }
        const { headers, rows, headerRow } = reportTable(bytes, excel ? name : undefined, fields.length, source.format);
        const custom = mode !== "single" || headers.length !== CANONICAL_HEADERS.length || CANONICAL_HEADERS.some(h => !headers.includes(h));
        const proposed = suggestions(headers, fields);
        const id = rows[0][headers.indexOf(proposed[1])];
        setMapping(proposed);
        setConfirmed(false);
        setPreview({ names, headers: custom ? headers : undefined, sample: rows[0],
          message: `Judul kolom di baris ${headerRow} · ${rows.length} transaksi` + (id ? " · ID pertama " + id : "") });
      } catch (error) {
        if (active) setPreview({ names, error: error instanceof SheetError ? error.message : "File tidak dapat dibaca." });
      }
    }
    void inspect(file).catch(() => {
      if (active) setPreview({ names: [], error: "Pratinjau gagal dimuat. Pilih ulang file." });
    });
    return () => { active = false; };
  }, [file, excel, name, fields, mode, paste]);

  const field = "block mt-1 w-full rounded-xl bg-white p-3 text-ink";
  return <fieldset className="space-y-3 min-w-0">
    {mode !== "single" && <>
      <legend className="font-bold">{mode === "orders" ? "1. Pesanan" : "2. Pencairan"}</legend>
      <p className="text-sm">Kolom wajib: {fields.map(fieldLabel).join(", ")}.</p>
    </>}
    <label className="block"><input type="checkbox" checked={paste} disabled={busy}
      onChange={event => { setPaste(event.target.checked); changeFile(); }} /> Tempel tabel {kind}</label>
    {paste ? <label className="block">Tabel {kind} (salin judul dan baris dari spreadsheet, pisahkan dengan tab)
      <textarea name={prefix + "paste"} required disabled={busy} rows={5} spellCheck={false}
        className={field} onChange={event => changeFile(event.target.value ? pastedReport(event.target.value) : undefined)} />
    </label> : <label className="block">File {kind}
      <input className={field} type="file" required name={prefix + "file"} accept=".csv,.xlsx,.tsv,.txt" disabled={busy}
        onChange={event => changeFile(event.target.files?.[0])} />
    </label>}
    {excel && <div className="space-y-2">
      <label className="block">Lembar detail transaksi
        <select className={field} required name={prefix + "sheet_name"} disabled={busy} value={name}
          onChange={event => {
            setName(event.target.value);
            setPreview({ names: preview.names });
          }}>
          <option value="" disabled>Pilih satu lembar</option>
          {preview.names.map(item => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
    </div>}
    {file && <div className="space-y-2">
      {preview.error ? <p role="alert">{preview.error}</p> :
        <p role="status" className="break-all">{preview.message ?? (!excel || name || !preview.names.length
          ? "Membaca file…" : "Pilih rincian pesanan. Jangan gunakan ringkasan.")}</p>}
    </div>}
    {preview.headers && <fieldset className="space-y-3">
      <legend className="font-bold">Cocokkan kolom transaksi</legend>
      <p>Periksa saran dan contoh baris pertama. Setiap kolom hanya boleh dipakai sekali. Kolom lain diabaikan.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map((key, i) => <div key={key} className="min-w-0">
          <label>{fieldLabel(key)}
            <select required className={field} value={mapping[i]} disabled={busy || preview.headers?.includes(key)}
              onChange={event => {
                setMapping(mapping.map((h, j) => i === j ? event.target.value : h));
                setConfirmed(false);
              }}>
              <option value="">Pilih kolom</option>
              {preview.headers?.map(h => <option key={h} value={h}>{h}</option>)}
            </select>
          </label>
          <small className="break-all">Contoh: {String(preview.sample?.[preview.headers?.indexOf(mapping[i]) ?? -1] ?? "") || "—"}</small>
        </div>)}
      </div>
      {!valid && <p role="alert">Lengkapi pilihan tanpa memakai kolom yang sama dua kali.</p>}
      <label><input type="checkbox" required disabled={!valid} checked={confirmed}
        onChange={event => setConfirmed(event.target.checked)} /> Saya sudah memeriksa pasangan kolom.</label>
      <input type="hidden" name={prefix + "column_map"} value={JSON.stringify(mapping)} />
    </fieldset>}
  </fieldset>;
}
