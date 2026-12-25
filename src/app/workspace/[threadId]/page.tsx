import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  ShieldCheck,
  Store,
} from "lucide-react";
import { AuditTrailTab } from "@/components/workspace/AuditTrailTab";
import { HitlReviewDrawer } from "@/components/workspace/HitlReviewDrawer";
import { LiveAgentConsole } from "@/components/workspace/LiveAgentConsole";
import { getPool } from "@/lib/db/pool";
import {
  formatBpsPercent,
  formatRupiah,
  stripIngestContext,
  type AuditFinding,
  type BatchStatus,
  type DeterministicSummary,
  type GateType,
  type HitlApproval,
  type HitlDecision,
  type SkuPriceUpdate,
} from "@/lib/domain/types";
import { evaluateTaxThresholdRadar } from "@/lib/rules/audit-rules";
import { FindingsAndRadarView } from "@/components/workspace/FindingsAndRadarView";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function toInt(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

export default async function WorkspaceBatchPage(context: {
  params: Promise<{ threadId: string }>;
}) {
  const { threadId } = await context.params;
  const pool = getPool();

  const batchRes = await pool.query(
    `SELECT id, thread_id, preset_type, store_name, marketplace, file_name,
            store_context, total_orders, gross_revenue_idr, detected_leakage_idr,
            status, created_at
     FROM settlement_batches
     WHERE thread_id = $1
     LIMIT 1`,
    [threadId]
  );

  if (batchRes.rowCount === 0) {
    notFound();
  }

  const batch = batchRes.rows[0];
  const storeContext = stripIngestContext(batch.store_context);
  const rawIngest =
    batch.store_context &&
    typeof batch.store_context === "object" &&
    "_ingest" in batch.store_context
      ? (batch.store_context._ingest as {
          headers?: string[];
          raw_rows?: unknown[];
          evidence_images?: Array<{ file_name: string; url: string }>;
          canonical_ready?: boolean;
        })
      : null;

  const txRes = await pool.query(
    `SELECT id, marketplace, order_id, sku_code, tx_date, quantity,
            gross_amount_idr, cogs_idr, cogs_estimated, admin_fee_idr,
            shipping_charged_idr, net_payout_idr, is_cod_return,
            tracking_number, courier, billed_weight_gram, evidence_image_url
     FROM settlement_transactions
     WHERE batch_id = $1
     ORDER BY tx_date ASC, order_id ASC`,
    [batch.id]
  );

  const findingsRes = await pool.query(
    `SELECT id, batch_id, transaction_id, finding_type,
            expected_amount_idr, actual_amount_idr, discrepancy_idr,
            regulation_ref, confidence_score, details, created_at
     FROM audit_findings
     WHERE batch_id = $1
     ORDER BY created_at ASC, id ASC`,
    [batch.id]
  );

  const hitlRes = await pool.query(
    `SELECT id, batch_id, thread_id, gate_type, idempotency_key,
            proposed_payload, final_payload, human_override_diff,
            decision, reviewer_note, generated_artifact_url,
            resolved_at, created_at
     FROM hitl_approvals
     WHERE batch_id = $1
     ORDER BY CASE gate_type
       WHEN 'GATE_1_DISPUTE' THEN 1
       WHEN 'GATE_2_TAX_PMK37' THEN 2
       ELSE 3
     END ASC`,
    [batch.id]
  );

  const skuUpdatesRes = await pool.query(
    `SELECT id, batch_id, approval_id, sku_code, current_price_idr,
            cogs_idr, current_margin_bps, recommended_price_idr,
            approved_price_idr, projected_margin_bps, created_at
     FROM sku_price_updates
     WHERE batch_id = $1
     ORDER BY sku_code ASC`,
    [batch.id]
  );

  const skuPriceUpdates: SkuPriceUpdate[] = skuUpdatesRes.rows.map((s) => ({
    id: String(s.id),
    batch_id: String(s.batch_id),
    approval_id: String(s.approval_id),
    sku_code: String(s.sku_code),
    current_price_idr: toInt(s.current_price_idr),
    cogs_idr: toInt(s.cogs_idr),
    current_margin_bps: toInt(s.current_margin_bps),
    recommended_price_idr: toInt(s.recommended_price_idr),
    approved_price_idr: toInt(s.approved_price_idr),
    projected_margin_bps: toInt(s.projected_margin_bps),
    created_at:
      s.created_at instanceof Date
        ? s.created_at.toISOString()
        : String(s.created_at ?? new Date().toISOString()),
  }));

  const hitlApprovals: HitlApproval[] = hitlRes.rows.map((row) => ({
    id: String(row.id),
    batch_id: String(row.batch_id),
    thread_id: String(row.thread_id),
    gate_type: row.gate_type as GateType,
    idempotency_key: row.idempotency_key ? String(row.idempotency_key) : null,
    proposed_payload:
      row.proposed_payload && typeof row.proposed_payload === "object"
        ? (row.proposed_payload as Record<string, unknown>)
        : {},
    final_payload:
      row.final_payload && typeof row.final_payload === "object"
        ? (row.final_payload as Record<string, unknown>)
        : null,
    human_override_diff:
      row.human_override_diff && typeof row.human_override_diff === "object"
        ? (row.human_override_diff as Record<string, unknown>)
        : null,
    decision: row.decision as HitlDecision,
    reviewer_note: row.reviewer_note ? String(row.reviewer_note) : null,
    generated_artifact_url: row.generated_artifact_url
      ? String(row.generated_artifact_url)
      : null,
    resolved_at:
      row.resolved_at instanceof Date
        ? row.resolved_at.toISOString()
        : row.resolved_at
          ? String(row.resolved_at)
          : null,
    created_at:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at ?? new Date().toISOString()),
  }));

  const findings: AuditFinding[] = findingsRes.rows.map((f) => ({
    id: String(f.id),
    batch_id: String(f.batch_id),
    transaction_id: f.transaction_id ? String(f.transaction_id) : null,
    finding_type: f.finding_type,
    expected_amount_idr: toInt(f.expected_amount_idr),
    actual_amount_idr: toInt(f.actual_amount_idr),
    discrepancy_idr: toInt(f.discrepancy_idr),
    regulation_ref: f.regulation_ref ? String(f.regulation_ref) : null,
    confidence_score: Number(f.confidence_score ?? 1),
    details:
      f.details && typeof f.details === "object"
        ? (f.details as Record<string, unknown>)
        : {},
    created_at:
      f.created_at instanceof Date
        ? f.created_at.toISOString()
        : String(f.created_at ?? new Date().toISOString()),
  }));

  const grossRevenue = toInt(batch.gross_revenue_idr);
  const ytdTotal = storeContext.ytd_prior_revenue_idr + grossRevenue;

  let deterministicSummary: DeterministicSummary | null = null;
  if (
    findings.length > 0 ||
    batch.status === "WAITING_HITL" ||
    batch.status === "COMPLETED"
  ) {
    let adminLeak = 0;
    let codLeak = 0;
    let shippingLeak = 0;
    const erodedSkus = new Set<string>();
    for (const f of findings) {
      if (f.finding_type === "ADMIN_DISCOUNT_MISSING") adminLeak += f.discrepancy_idr;
      else if (f.finding_type === "COD_RETURN_OVERCHARGE") codLeak += f.discrepancy_idr;
      else if (f.finding_type === "SHIPPING_DISCREPANCY") shippingLeak += f.discrepancy_idr;
      else if (f.finding_type === "MARGIN_EROSION") {
        erodedSkus.add(String(f.details?.sku_code ?? f.id));
      }
    }
    const taxRadar = evaluateTaxThresholdRadar(
      storeContext.ytd_prior_revenue_idr,
      grossRevenue
    );
    deterministicSummary = {
      total_orders: toInt(batch.total_orders),
      gross_revenue_idr: grossRevenue,
      total_leakage_idr: adminLeak + codLeak + shippingLeak,
      admin_discount_leakage_idr: adminLeak,
      cod_return_leakage_idr: codLeak,
      shipping_discrepancy_idr: shippingLeak,
      ytd_prior_revenue_idr: taxRadar.ytd_prior_revenue_idr,
      ytd_total_revenue_idr: taxRadar.ytd_total_revenue_idr,
      tax_status: taxRadar.tax_status,
      estimated_pph22_idr: taxRadar.estimated_pph22_idr,
      eroded_sku_count: erodedSkus.size,
    };
  }

  return (
    <div className="min-h-screen bg-cream text-ink">
      <header className="border-b border-border-soft bg-cream/90 backdrop-blur sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <Link
            href="/workspace"
            className="inline-flex items-center gap-2 text-sm font-semibold text-charcoal hover:text-ink"
          >
            <ArrowLeft className="w-4 h-4" />
            Batch Baru
          </Link>
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-block font-mono text-xs text-muted">
              {String(batch.thread_id)}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-charcoal text-lime px-3 py-1 text-xs font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" />
              {String(batch.status)}
            </span>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-5 sm:px-8 py-8 space-y-6">
        {/* Batch Overview */}
        <section className="bg-charcoal text-white rounded-3xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-lime text-ink px-3 py-0.5 text-xs font-bold uppercase">
                {String(batch.preset_type)}
              </span>
              <span className="inline-flex items-center rounded-full bg-white/10 text-zinc-200 px-3 py-0.5 text-xs font-mono">
                {String(batch.marketplace)}
              </span>
              <span className="inline-flex items-center gap-1 text-xs text-zinc-300">
                <FileSpreadsheet className="w-3.5 h-3.5" />
                {String(batch.file_name)}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              {storeContext.store_name}
            </h1>
            <p className="text-xs font-mono text-zinc-400 break-all">
              batch_id: {String(batch.id)}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 shrink-0">
            <div className="rounded-2xl bg-white/5 border border-white/10 px-4 py-3">
              <div className="text-[11px] uppercase tracking-wider text-zinc-400">
                Order
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-lime">
                {toInt(batch.total_orders)}
              </div>
            </div>
            <div className="rounded-2xl bg-white/5 border border-white/10 px-4 py-3">
              <div className="text-[11px] uppercase tracking-wider text-zinc-400">
                Gross Batch
              </div>
              <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-white">
                {formatRupiah(grossRevenue)}
              </div>
            </div>
            <div className="rounded-2xl bg-white/5 border border-white/10 px-4 py-3 col-span-2 sm:col-span-1">
              <div className="text-[11px] uppercase tracking-wider text-zinc-400">
                YTD Est.
              </div>
              <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-white">
                {formatRupiah(ytdTotal)}
              </div>
            </div>
          </div>
        </section>

        {/* Store Context & Persistence Info */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="bg-white rounded-3xl p-6 border border-border-soft space-y-3">
            <div className="flex items-center gap-2 text-charcoal font-bold">
              <Store className="w-4 h-4" />
              Store Context (Tersimpan di Neon)
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-muted">Pemilik (Sintetis)</dt>
                <dd className="font-medium text-ink">{storeContext.owner_name}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">NPWP Fiktif</dt>
                <dd className="font-mono text-ink">
                  {storeContext.fictional_npwp}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted">Alamat</dt>
                <dd className="text-ink">{storeContext.address}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Omzet YTD Sebelumnya</dt>
                <dd className="font-mono tabular-nums text-ink">
                  {formatRupiah(storeContext.ytd_prior_revenue_idr)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Target Margin / Default HPP</dt>
                <dd className="font-mono tabular-nums text-ink">
                  {formatBpsPercent(storeContext.target_margin_bps)} /{" "}
                  {formatBpsPercent(storeContext.default_cogs_bps)}
                </dd>
              </div>
            </dl>
          </div>

          <div className="bg-white rounded-3xl p-6 border border-border-soft space-y-3">
            <div className="flex items-center gap-2 text-charcoal font-bold">
              <Database className="w-4 h-4" />
              Status Persistensi Reload-Safe
            </div>
            <ul className="space-y-2 text-sm text-ink">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Settlement Transactions ternormalisasi:{" "}
                  <strong className="font-mono">{txRes.rowCount}</strong>
                </span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Baris mentah menunggu normalisasi:{" "}
                  <strong className="font-mono">
                    {rawIngest && !rawIngest.canonical_ready
                      ? rawIngest.raw_rows?.length ?? 0
                      : 0}
                  </strong>
                </span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Lampiran Shipping Evidence:{" "}
                  <strong className="font-mono">
                    {rawIngest?.evidence_images?.length ?? 0}
                  </strong>
                </span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  SKU Price Updates tersimpan:{" "}
                  <strong className="font-mono">
                    {skuPriceUpdates.length}
                  </strong>
                </span>
              </li>
            </ul>
            {rawIngest && !rawIngest.canonical_ready && rawIngest.headers && (
              <div className="pt-2">
                <p className="text-xs text-muted mb-1.5">
                  Header mentah terdeteksi (siap inferensi Schema Drift):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {rawIngest.headers.map((h) => (
                    <span
                      key={h}
                      className="rounded-full bg-cream-soft border border-border-soft px-2.5 py-0.5 font-mono text-[11px] text-charcoal"
                    >
                      {h}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Preview Table */}
        <section className="bg-white rounded-3xl p-6 border border-border-soft overflow-hidden">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-lg font-bold text-ink">
              Pratinjau Settlement Transactions
            </h2>
            <span className="text-xs font-mono text-muted">
              Menampilkan {Math.min(txRes.rows.length, 25)} dari {txRes.rows.length}{" "}
              baris ternormalisasi
            </span>
          </div>

          {txRes.rows.length === 0 ? (
            <div className="rounded-2xl bg-cream/70 border border-border-soft p-6 text-sm text-muted">
              Batch ini menggunakan skema non-kanonik ({" "}
              <strong className="text-ink">Schema Drift</strong> ). Baris mentah
              telah tersimpan aman di Neon dan akan dinormalisasi saat alur agen
              dijalankan.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm border-collapse">
                <thead>
                  <tr className="border-b border-border-soft text-muted">
                    <th className="py-2.5 pr-4 font-semibold">Order ID</th>
                    <th className="py-2.5 pr-4 font-semibold">Platform</th>
                    <th className="py-2.5 pr-4 font-semibold">SKU</th>
                    <th className="py-2.5 pr-4 font-semibold text-right">Gross</th>
                    <th className="py-2.5 pr-4 font-semibold text-right">Admin</th>
                    <th className="py-2.5 pr-4 font-semibold text-right">Ongkir</th>
                    <th className="py-2.5 pr-4 font-semibold text-right">Net Payout</th>
                    <th className="py-2.5 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-soft/70 font-mono text-xs tabular-nums">
                  {txRes.rows.slice(0, 25).map((tx) => (
                    <tr key={String(tx.id)}>
                      <td className="py-2.5 pr-4 whitespace-nowrap text-ink font-medium">
                        {String(tx.order_id)}
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap text-charcoal">
                        {String(tx.marketplace)}
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap text-charcoal">
                        {String(tx.sku_code)}
                      </td>
                      <td className="py-2.5 pr-4 text-right whitespace-nowrap">
                        {formatRupiah(toInt(tx.gross_amount_idr))}
                      </td>
                      <td className="py-2.5 pr-4 text-right whitespace-nowrap">
                        {formatRupiah(toInt(tx.admin_fee_idr))}
                      </td>
                      <td className="py-2.5 pr-4 text-right whitespace-nowrap">
                        {formatRupiah(toInt(tx.shipping_charged_idr))}
                      </td>
                      <td className="py-2.5 pr-4 text-right whitespace-nowrap text-ink font-semibold">
                        {formatRupiah(toInt(tx.net_payout_idr))}
                      </td>
                      <td className="py-2.5 whitespace-nowrap">
                        {tx.is_cod_return ? (
                          <span className="inline-flex rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 text-[10px] font-sans font-semibold">
                            COD Retur
                          </span>
                        ) : tx.evidence_image_url ? (
                          <span className="inline-flex rounded-full bg-lime text-ink px-2 py-0.5 text-[10px] font-sans font-semibold">
                            Bukti Resi
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-cream-soft text-muted px-2 py-0.5 text-[10px] font-sans font-semibold">
                            Normal
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <LiveAgentConsole
          threadId={String(batch.thread_id)}
          batchId={String(batch.id)}
          initialStatus={batch.status as BatchStatus}
        />

        <HitlReviewDrawer
          approvals={hitlApprovals}
          storeContext={storeContext}
          batchStatus={batch.status as BatchStatus}
          findings={findings}
          skuPriceUpdates={skuPriceUpdates}
        />

        {deterministicSummary && (
          <FindingsAndRadarView
            summary={deterministicSummary}
            findings={findings}
          />
        )}

        <AuditTrailTab batchId={String(batch.id)} />
      </main>
    </div>
  );
}
