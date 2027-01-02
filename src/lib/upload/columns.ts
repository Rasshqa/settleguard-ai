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

export const ORDER_FIELDS = CANONICAL_HEADERS.filter((_, i) => i < 7 || i >= 10);
export const RELEASE_FIELDS = ["marketplace", "order_id", "sku_code", "gross_amount_idr",
  "admin_fee_idr", "shipping_charged_idr", "net_payout_idr", "release_status"];
const allFields: readonly string[] = [...CANONICAL_HEADERS, "release_status"];
export const labels = [
  "Marketplace", "ID pesanan", "Kode SKU", "Tanggal transaksi", "Jumlah barang",
  "Penjualan bruto", "HPP", "Biaya admin", "Ongkir dibebankan", "Pencairan bersih",
  "Retur COD", "Nomor resi", "Kurir", "Kota asal", "Kota tujuan", "Berat tagihan (gram)", "Status pencairan",
];
const aliases = [
  "platform", "nomor pesanan|order number", "sku", "tanggal pesanan|order date", "qty",
  "gross amount|omzet", "cost of goods sold|cogs", "admin fee|biaya administrasi",
  "shipping charged|ongkir", "net payout|dana diterima", "cod return", "tracking number",
  "carrier", "origin city", "destination city", "billed weight gram", "settlement status|status dana",
];
export const normalize = (s: string) => s.trim().toLowerCase().replace(/[ _-]+/g, " ");
export const fieldLabel = (key: string) => labels[allFields.indexOf(key)];
export function suggestions(headers: string[], fields: readonly string[] = CANONICAL_HEADERS) {
  return fields.map(key => {
    const i = allFields.indexOf(key);
    if (headers.includes(key)) return key;
    const names = [key, labels[i], ...aliases[i].split("|")].map(normalize);
    const matches = headers.filter(h => names.includes(normalize(h)));
    return matches.length === 1 ? matches[0] : "";
  });
}
