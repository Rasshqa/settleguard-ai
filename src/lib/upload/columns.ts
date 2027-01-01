import type { CanonicalField } from "@/lib/domain/types";

export const CANONICAL_HEADERS = [
  "marketplace",
  "order_id",
  "sku_code",
  "tx_date",
  "quantity",
  "gross_amount_idr",
  "cogs_idr",
  "admin_fee_idr",
  "shipping_charged_idr",
  "net_payout_idr",
  "is_cod_return",
  "tracking_number",
  "courier",
  "origin_city",
  "destination_city",
  "billed_weight_gram",
] as const satisfies readonly CanonicalField[];

export const labels = [
  "Marketplace", "ID pesanan", "Kode SKU", "Tanggal transaksi", "Jumlah barang",
  "Penjualan bruto", "HPP", "Biaya admin", "Ongkir dibebankan", "Pencairan bersih",
  "Retur COD", "Nomor resi", "Kurir", "Kota asal", "Kota tujuan", "Berat tagihan (gram)",
];
const aliases = [
  "platform", "nomor pesanan|order number", "sku", "tanggal pesanan|order date", "qty",
  "gross amount|omzet", "cost of goods sold|cogs", "admin fee|biaya administrasi",
  "shipping charged|ongkir", "net payout|dana diterima", "cod return", "tracking number",
  "carrier", "origin city", "destination city", "billed weight gram",
];
export const normalize = (s: string) => s.trim().toLowerCase().replace(/[ _-]+/g, " ");
export function suggestions(headers: string[]) {
  return CANONICAL_HEADERS.map((key, i) => {
    if (headers.includes(key)) return key;
    const names = [key, labels[i], ...aliases[i].split("|")].map(normalize);
    const matches = headers.filter(h => names.includes(normalize(h)));
    return matches.length === 1 ? matches[0] : "";
  });
}
