# SettleGuard AI

Autonomous financial settlement audit, tax compliance, and margin protection for Indonesian UMKM sellers operating across Shopee and TikTok Shop.

## Language

**Settlement Batch**:
One uploaded or preset audit run containing a set of marketplace **Settlement Transactions** scoped to a single isolated seller review.
_UI label_: Sesi Pengecekan
_Avoid_: Upload, job, session, report

**Store Context**:
The seller identity and baseline financial profile attached to a **Settlement Batch**, including prior year-to-date gross revenue, fictional tax identifier, owner name, address, and target margin percentage.
_UI label_: Profil Toko
_Avoid_: Shop profile, merchant account, settings

**Settlement Transaction**:
A single normalized marketplace order entry within a **Settlement Batch**, capturing revenue, fees, shipping charges, logistics metadata, cost of goods, and return status.
_UI label_: Transaksi Pesanan
_Avoid_: Row, order line, record

**Schema Mapping**:
A remembered translation from a marketplace file's raw column headers to SettleGuard's canonical **Settlement Transaction** fields.
_UI label_: Format Kolom Laporan
_Avoid_: Column config, header map

**Schema Drift**:
The event when a marketplace file arrives with column headers that have no existing **Schema Mapping** and must be inferred once before deterministic reuse.
_UI label_: Format Kolom Baru
_Avoid_: Format error, CSV mismatch

**Shipping Evidence**:
A photo of a parcel waybill or digital scale attached to a **Settlement Transaction** to verify billed shipping weight and tracking identity.
_UI label_: Foto Resi & Timbangan
_Avoid_: Receipt photo, attachment, image

**Audit Finding**:
A specific revenue leakage or margin erosion discrepancy detected deterministically for a **Settlement Batch**, with expected amount, actual amount, discrepancy, and regulatory reference.
_UI label_: Temuan Selisih
_Avoid_: Alert, flag, anomaly, issue

**Deterministic Summary**:
The exact integer-Rupiah financial roll-up computed from a **Settlement Batch** and its **Audit Findings**, serving as the single source of truth against which drafted narratives are verified.
_UI label_: Ringkasan Perhitungan
_Avoid_: Totals, stats, AI summary

**Tax Threshold Radar**:
The year-to-date revenue status of a **Settlement Batch** measured against the Rp500.000.000 PPh 22 exemption threshold under PMK 37/2025, categorized as safe, approaching threshold, or exceeded threshold.
_UI label_: Pantauan Batas Pajak Rp500 Juta
_Avoid_: Tax meter, revenue counter

**HITL Gate**:
An explicit human-in-the-loop review checkpoint that pauses automated execution until a reviewer approves, edits, or rejects a proposed **Dispute Pack**, **Tax Declaration**, or **SKU Price Update**.
_UI label_: Langkah Persetujuan
_Avoid_: Approval step, checkpoint modal, confirmation

**Dispute Pack**:
The formal appeal document prepared at the first **HITL Gate** summarizing verified **Audit Findings**, regulatory references, and **Shipping Evidence** discrepancies for marketplace submission.
_UI label_: Surat Klaim Marketplace
_Avoid_: Appeal document, complaint file

**Tax Declaration**:
The UMKM revenue compliance statement prepared at the second **HITL Gate** under PMK 37/2025 based on the **Store Context** and **Tax Threshold Radar**.
_UI label_: Surat Pernyataan Pajak
_Avoid_: Tax form, exemption letter

**SKU Price Update**:
A recommended and human-approved selling price adjustment produced at the third **HITL Gate** to restore net margin above the target floor for an eroded product SKU within a **Settlement Batch**.
_UI label_: Pembaruan Harga Produk
_Avoid_: Pricing change, margin fix

**Audit Chain**:
The tamper-evident, sequentially linked SHA-256 history of automated decisions, tool executions, and human overrides recorded within a single **Settlement Batch**.
_UI label_: Riwayat Verifikasi Anti-Diubah
_Avoid_: Activity log, history, event log
