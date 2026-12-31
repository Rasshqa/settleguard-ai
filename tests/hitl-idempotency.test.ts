import { ownerHash, sessionCookie } from "@/lib/session";
import { digest, reviewFields } from "@/lib/hitl/proposal";
import { revisionContent } from "@/lib/hitl/canonical";
import type { ResolveHitlGateInput } from "@/lib/hitl/resolve-gate";
import crypto from "node:crypto";
import "./test-db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closePool, getPool } from "@/lib/db/pool";
import { verifyAuditChain } from "@/lib/audit/hash-chain";
import {
  DEFAULT_STORE_CONTEXT,
  type AuditFinding,
  type HitlApproval,
  type StoreContext,
} from "@/lib/domain/types";
import {
  HitlResolutionError,
  computeOverrideDiff,
  mergeFinalPayload,
  resolveHitlGate,
} from "@/lib/hitl/resolve-gate";
import {
  generateDisputePackPdf,
  generateTaxDeclarationPdf,
  sanitizeWinAnsi,
} from "@/lib/documents/pdf-generator";
import {
  formatCsvNumberCell,
  generateSkuPriceUpdatesCsv,
  sanitizeCsvCell,
} from "@/lib/documents/csv-exporter";
import { computeProjectedMarginBps } from "@/lib/rules/audit-rules";
import { GET as downloadDocumentRoute } from "@/app/api/v1/documents/[approvalId]/download/route";



const token = crypto.randomBytes(32).toString("hex");
const owner = ownerHash(token);
async function reviewAndResolve(input: Omit<ResolveHitlGateInput, "owner" | "proposalHash" | "proposalVersion">) {
  const result = await getPool().query("SELECT * FROM hitl_approvals WHERE id=$1", [input.approvalId]);
  const { proposal_hash: proposalHash, proposal_version: proposalVersion } = reviewFields(result.rows[0]);
  const revisionHash = input.editedPayload ? digest(revisionContent(proposalHash, proposalVersion, input.editedPayload)) : undefined;
  return resolveHitlGate({ ...input, owner, proposalHash, proposalVersion, revisionHash });
}

const TEST_PREFIX = "[TEST-HITL]";
const createdBatchIds: string[] = [];

function makeGate1Proposed(narrative = "Draf banding awal berdasarkan audit deterministik Rp1.500.000.") {
  return {
    title: "Paket Banding Permen UMKM 3/2026 & Ongkir",
    structured_numbers: {
      total_leakage_idr: 1_500_000,
      admin_discount_leakage_idr: 900_000,
      cod_return_leakage_idr: 350_000,
      shipping_discrepancy_idr: 250_000,
      total_orders: 25,
      gross_revenue_idr: 38_000_000,
    },
    narrative_text: narrative,
    regulation_refs: ["Permen UMKM No. 3/2026"],
    verifier_status: {
      passed: true,
      diff_idr: 0,
      fallback_used: false,
      source: "gemini_ai",
      layer1_checked: 12,
      layer2_checked: 3,
    },
  };
}

function makeGate2Proposed(narrative = "Surat pernyataan omzet UMKM sesuai PMK 37/2025 dengan total YTD Rp480.000.000.") {
  return {
    title: "Surat Pernyataan Omzet UMKM (PMK 37/2025)",
    structured_numbers: {
      ytd_prior_revenue_idr: 442_000_000,
      batch_gross_revenue_idr: 38_000_000,
      ytd_total_revenue_idr: 480_000_000,
      threshold_idr: 500_000_000,
      estimated_pph22_idr: 0,
      tax_status: "APPROACHING_THRESHOLD",
    },
    narrative_text: narrative,
    regulation_refs: ["PMK 37/2025"],
    verifier_status: {
      passed: true,
      diff_idr: 0,
      fallback_used: true,
      source: "deterministic_fallback",
      layer1_checked: 6,
      layer2_checked: 2,
    },
  };
}

function makeGate3Proposed() {
  return {
    title: "Rekomendasi Harga SKU (Target Margin 15%)",
    structured_numbers: {
      eroded_sku_count: 1,
      sku_items: [
        {
          sku_code: "KNS-ROBUSTA-1KG",
          current_price_idr: 100_000,
          cogs_idr: 78_000,
          current_margin_bps: 1000,
          recommended_price_idr: 106_000,
          projected_margin_bps: 1520,
        },
      ],
    },
    narrative_text: "Terdapat 1 SKU dengan margin di bawah 15%.",
    regulation_refs: ["Target Margin UMKM (Lantai 15%)"],
    verifier_status: {
      passed: true,
      diff_idr: 0,
      fallback_used: true,
      source: "deterministic_fallback",
      layer1_checked: 7,
      layer2_checked: 1,
    },
  };
}

async function seedBatchWithGates(label: string) {
  const pool = getPool();
  const threadId = `test-hitl-${label}-${crypto.randomUUID()}`;
  const storeContextWithIngest = {
    ...DEFAULT_STORE_CONTEXT,
    store_name: `${TEST_PREFIX} ${label}`,
    _ingest: {
      headers: ["order_id", "gross_amount_idr"],
      raw_rows: [{ order_id: "ORD-001", gross_amount_idr: 100000 }],
      evidence_images: [],
      canonical_ready: true,
    },
  };

  const batchRes = await pool.query(
    `INSERT INTO settlement_batches (
       thread_id, preset_type, store_name, marketplace, file_name,
       store_context, total_orders, gross_revenue_idr, detected_leakage_idr, status
     )
     VALUES ($1, 'standard', $2, 'mixed', 'test-hitl.csv', $3::jsonb, 25, 38000000, 1500000, 'WAITING_HITL')
     RETURNING id, thread_id`,
    [threadId, `${TEST_PREFIX} ${label}`, JSON.stringify(storeContextWithIngest)]
  );

  const batchId = String(batchRes.rows[0].id);
  await pool.query("UPDATE settlement_batches SET owner_hash=$2 WHERE id=$1", [batchId, owner]);
  createdBatchIds.push(batchId);

  const gate1Res = await pool.query(
    `INSERT INTO hitl_approvals (batch_id, thread_id, gate_type, proposed_payload, decision)
     VALUES ($1, $2, 'GATE_1_DISPUTE', $3::jsonb, 'ACTIVE_PENDING')
     RETURNING id`,
    [batchId, threadId, JSON.stringify(makeGate1Proposed())]
  );
  const gate2Res = await pool.query(
    `INSERT INTO hitl_approvals (batch_id, thread_id, gate_type, proposed_payload, decision)
     VALUES ($1, $2, 'GATE_2_TAX_PMK37', $3::jsonb, 'QUEUED_PENDING')
     RETURNING id`,
    [batchId, threadId, JSON.stringify(makeGate2Proposed())]
  );
  const gate3Res = await pool.query(
    `INSERT INTO hitl_approvals (batch_id, thread_id, gate_type, proposed_payload, decision)
     VALUES ($1, $2, 'GATE_3_SKU_PRICING', $3::jsonb, 'QUEUED_PENDING')
     RETURNING id`,
    [batchId, threadId, JSON.stringify(makeGate3Proposed())]
  );

  return {
    batchId,
    threadId,
    gate1Id: String(gate1Res.rows[0].id),
    gate2Id: String(gate2Res.rows[0].id),
    gate3Id: String(gate3Res.rows[0].id),
  };
}

describe("Pure HITL diff & merge helpers", () => {
  it("computeOverrideDiff detects changed narrative and nested store_profile fields while ignoring unchanged fields and verifier_status", () => {
    const before = {
      narrative_text: "Draf awal",
      store_profile: {
        store_name: "Kopi Nusantara Sintetis",
        fictional_npwp: "00.000.000.0-000.000",
        owner_name: "Budi Santoso",
        address: "Jl. Lama No. 1",
      },
      structured_numbers: { total_leakage_idr: 1_500_000 },
      verifier_status: { passed: true, diff_idr: 0, fallback_used: false },
    };

    const after = {
      narrative_text: "Draf revisi oleh pemilik toko",
      store_profile: {
        store_name: "Kopi Nusantara Bogor",
        fictional_npwp: "00.000.000.0-000.000",
        owner_name: "Budi Santoso",
        address: "Jl. Baru No. 88, Bogor",
      },
      structured_numbers: { total_leakage_idr: 1_500_000 },
      verifier_status: { passed: true, diff_idr: 0, fallback_used: true },
    };

    const diff = computeOverrideDiff(before, after);

    expect(diff).toEqual({
      narrative_text: {
        before: "Draf awal",
        after: "Draf revisi oleh pemilik toko",
      },
      "store_profile.store_name": {
        before: "Kopi Nusantara Sintetis",
        after: "Kopi Nusantara Bogor",
      },
      "store_profile.address": {
        before: "Jl. Lama No. 1",
        after: "Jl. Baru No. 88, Bogor",
      },
    });
    expect(diff["verifier_status"]).toBeUndefined();
    expect(diff["store_profile.fictional_npwp"]).toBeUndefined();
  });

  it("mergeFinalPayload preserves structured_numbers and verifier_status while applying allowed Gate 1 and Gate 2 edits", () => {
    const gate1Proposed = makeGate1Proposed();
    const merged1 = mergeFinalPayload(gate1Proposed, {
      narrative_text: "Narasi baru yang disetujui",
      structured_numbers: { total_leakage_idr: 999_999_999 },
      verifier_status: { passed: false, diff_idr: 999 },
    });

    expect(merged1.narrative_text).toBe("Narasi baru yang disetujui");
    expect(merged1.structured_numbers).toEqual(gate1Proposed.structured_numbers);
    expect(merged1.verifier_status).toEqual(gate1Proposed.verifier_status);

    const gate2Proposed = makeGate2Proposed();
    const merged2 = mergeFinalPayload(gate2Proposed, {
      narrative_text: "Pernyataan PMK 37/2025 diperbarui",
      store_profile: {
        store_name: "Toko Baru",
        fictional_npwp: "01.234.567.8-901.000",
        owner_name: "Siti Aminah",
        address: "Jl. Merdeka No. 10, Bandung",
      },
    });

    expect(merged2.narrative_text).toBe("Pernyataan PMK 37/2025 diperbarui");
    expect(merged2.store_profile).toEqual({
      store_name: "Toko Baru",
      fictional_npwp: "01.234.567.8-901.000",
      owner_name: "Siti Aminah",
      address: "Jl. Merdeka No. 10, Bandung",
    });
    expect(merged2.structured_numbers).toEqual(gate2Proposed.structured_numbers);
    expect(merged2.verifier_status).toEqual(gate2Proposed.verifier_status);
  });
});

describe("Pure-JS pdf-lib generators & WinAnsi sanitizer", () => {
  it("sanitizeWinAnsi converts special Indonesian typography and strips emojis safely", () => {
    const raw =
      "Omzet ≥ Rp500.000.000 → PPh 22 ≤ 0,5% — “Kopi Nusantara” ‘Sintetis’ • 2× lebih cepat… 🚀🔥\u00A0OK";
    const cleaned = sanitizeWinAnsi(raw);

    expect(cleaned).toContain(">=");
    expect(cleaned).toContain("<=");
    expect(cleaned).toContain("->");
    expect(cleaned).toContain("-");
    expect(cleaned).toContain('"Kopi Nusantara"');
    expect(cleaned).toContain("'Sintetis'");
    expect(cleaned).toContain("2x");
    expect(cleaned).toContain("...");
    expect(cleaned).not.toContain("🚀");
    expect(cleaned).not.toContain("🔥");
    expect(cleaned).not.toContain("\u00A0");
  });

  it("generateDisputePackPdf produces a valid PDF buffer starting with %PDF- even with non-WinAnsi glyphs", async () => {
    const storeContext: StoreContext = {
      ...DEFAULT_STORE_CONTEXT,
      store_name: "Kopi Nusantara — “Sintetis” 🚀",
    };
    const approval: HitlApproval = {
      id: "11111111-1111-4111-8111-111111111111",
      batch_id: "22222222-2222-4222-8222-222222222222",
      thread_id: "thread-pdf-dispute-test",
      gate_type: "GATE_1_DISPUTE",
      idempotency_key: "idem-dispute-1",
      proposed_payload: makeGate1Proposed(),
      final_payload: makeGate1Proposed(
        "Mohon peninjauan ulang potongan biaya admin ≥ 8% → 4% berdasarkan Permen UMKM 3/2026 🚀.\n" +
          "Seluruh nominal telah diverifikasi dengan selisih Rp0. ".repeat(18)
      ),
      human_override_diff: {
        narrative_text: { before: "awal", after: "baru" },
      },
      decision: "EDITED",
      reviewer_note: "Lampirkan bukti resi timbang JNE/J&T/SiCepat.",
      generated_artifact_url: "/api/v1/documents/11111111-1111-4111-8111-111111111111/download",
      resolved_at: "2026-12-25T08:00:00.000Z",
      created_at: "2026-12-25T07:55:00.000Z",
    };
    const findings: AuditFinding[] = [
      {
        id: "33333333-3333-4333-8333-333333333333",
        batch_id: approval.batch_id,
        transaction_id: null,
        finding_type: "ADMIN_DISCOUNT_MISSING",
        expected_amount_idr: 40_000,
        actual_amount_idr: 80_000,
        discrepancy_idr: 40_000,
        regulation_ref: "Permen UMKM No. 3/2026",
        confidence_score: 1,
        details: { order_id: "SHP-001", marketplace: "shopee" },
        created_at: "2026-12-25T07:54:00.000Z",
      },
      {
        id: "44444444-4444-4444-8444-444444444444",
        batch_id: approval.batch_id,
        transaction_id: null,
        finding_type: "SHIPPING_DISCREPANCY",
        expected_amount_idr: 18_000,
        actual_amount_idr: 45_000,
        discrepancy_idr: 27_000,
        regulation_ref: "Bukti Timbang Resi & Tarif Kurir",
        confidence_score: 0.96,
        details: {
          order_id: "SHP-009",
          tracking_number: "SG-JNE-2026-001",
          actual_weight_gram: 1200,
          billed_weight_gram: 3000,
          source: "local_fallback",
        },
        created_at: "2026-12-25T07:54:00.000Z",
      },
    ];

    const pdfBytes = await generateDisputePackPdf({
      batch: {
        id: approval.batch_id,
        thread_id: approval.thread_id,
        store_name: storeContext.store_name,
        marketplace: "mixed",
        file_name: "demo-standard.csv",
        total_orders: 25,
        gross_revenue_idr: 38_000_000,
        detected_leakage_idr: 1_500_000,
      },
      storeContext,
      approval,
      findings,
    });

    expect(pdfBytes.byteLength).toBeGreaterThan(1024);
    const header = Buffer.from(pdfBytes.slice(0, 5)).toString("ascii");
    expect(header).toBe("%PDF-");
  });

  it("generateTaxDeclarationPdf produces a valid PMK 37/2025 PDF buffer starting with %PDF-", async () => {
    const storeContext: StoreContext = {
      ...DEFAULT_STORE_CONTEXT,
      ytd_prior_revenue_idr: 470_000_000,
    };
    const approval: HitlApproval = {
      id: "55555555-5555-4555-8555-555555555555",
      batch_id: "22222222-2222-4222-8222-222222222222",
      thread_id: "thread-pdf-tax-test",
      gate_type: "GATE_2_TAX_PMK37",
      idempotency_key: "idem-tax-1",
      proposed_payload: makeGate2Proposed(),
      final_payload: {
        ...makeGate2Proposed("Pernyataan resmi omzet kumulatif YTD ≤ Rp508.000.000 (PPh 22 0,5% = Rp40.000) ✅."),
        store_profile: {
          store_name: "Kopi Nusantara Sintetis Edited",
          fictional_npwp: "01.999.888.7-000.000",
          owner_name: "Budi Santoso (Direvisi)",
          address: "Jl. Pajajaran No. 99, Bogor",
        },
        structured_numbers: {
          ytd_prior_revenue_idr: 470_000_000,
          batch_gross_revenue_idr: 38_000_000,
          ytd_total_revenue_idr: 508_000_000,
          threshold_idr: 500_000_000,
          estimated_pph22_idr: 40_000,
          tax_status: "EXCEEDED_THRESHOLD",
        },
      },
      human_override_diff: null,
      decision: "APPROVED",
      reviewer_note: null,
      generated_artifact_url: "/api/v1/documents/55555555-5555-4555-8555-555555555555/download",
      resolved_at: "2026-12-25T08:05:00.000Z",
      created_at: "2026-12-25T07:55:00.000Z",
    };

    const pdfBytes = await generateTaxDeclarationPdf({
      batch: {
        id: approval.batch_id,
        thread_id: approval.thread_id,
        store_name: storeContext.store_name,
        marketplace: "mixed",
        file_name: "demo-standard.csv",
        total_orders: 25,
        gross_revenue_idr: 38_000_000,
        detected_leakage_idr: 1_500_000,
      },
      storeContext,
      approval,
    });

    expect(pdfBytes.byteLength).toBeGreaterThan(1024);
    const header = Buffer.from(pdfBytes.slice(0, 5)).toString("ascii");
    expect(header).toBe("%PDF-");
  });
});

describe("Neon PostgreSQL HITL resolution & idempotency integration", () => {
  beforeAll(async () => {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL must be set explicitly for integration tests.");
    }
    await getPool().query("SELECT 1");
  }, 30_000);

  afterAll(async () => {
    const pool = getPool();
    if (createdBatchIds.length > 0) {
      await pool.query(
        `DELETE FROM settlement_batches WHERE id = ANY($1::uuid[]) AND store_name LIKE $2`,
        [createdBatchIds, `${TEST_PREFIX}%`]
      );
    }
  }, 30_000);

  it("approves Gate 1, advances Gate 2 to ACTIVE_PENDING, replays duplicate Idempotency-Key safely, and rejects cross-gate key reuse", async () => {
    const { batchId, gate1Id, gate2Id } = await seedBatchWithGates("approve-replay");
    const idemKey = `idem-g1-approve-${crypto.randomUUID()}`;

    const first = await reviewAndResolve({
      approvalId: gate1Id,
      idempotencyKey: idemKey,
      decision: "APPROVED",
      reviewerNote: "Disetujui sesuai temuan audit.",
    });

    expect(first.idempotent_replay).toBe(false);
    expect(first.approval.decision).toBe("APPROVED");
    expect(first.approval.generated_artifact_url).toBe(
      `/api/v1/documents/${gate1Id}/download`
    );
    expect(first.next_gate).toBe("GATE_2_TAX_PMK37");

    // Duplicate replay with same key & approvalId
    const replay = await reviewAndResolve({
      approvalId: gate1Id,
      idempotencyKey: idemKey,
      decision: "APPROVED",
    });

    expect(replay.idempotent_replay).toBe(true);
    expect(replay.approval.id).toBe(gate1Id);
    expect(replay.approval.decision).toBe("APPROVED");

    const pool = getPool();
    const g2Res = await pool.query(
      `SELECT decision FROM hitl_approvals WHERE id = $1`,
      [gate2Id]
    );
    expect(g2Res.rows[0].decision).toBe("ACTIVE_PENDING");

    const logsRes = await pool.query(
      `SELECT actor, action_type, payload FROM audit_logs WHERE batch_id = $1 ORDER BY batch_seq ASC`,
      [batchId]
    );
    expect(logsRes.rowCount).toBe(1);
    expect(logsRes.rows[0].actor).toBe("HUMAN_USER");
    expect(logsRes.rows[0].payload.decision).toBe("APPROVED");

    const chainCheck = await verifyAuditChain(batchId);
    expect(chainCheck.valid).toBe(true);
    expect(chainCheck.checked_count).toBe(1);

    // Same idempotency key on Gate 2 must throw 409
    await expect(
      reviewAndResolve({
        approvalId: gate2Id,
        idempotencyKey: idemKey,
        decision: "APPROVED",
      })
    ).rejects.toMatchObject({ status: 409 });
  }, 45_000);

  it("edits Gate 1 with exact human_override_diff logged, then edits Gate 2 store_profile preserving _ingest, then tests Gate 2 rejection in separate batch", async () => {
    const { batchId, gate1Id, gate2Id, gate3Id } = await seedBatchWithGates("edit-flow");

    const g1Edit = await reviewAndResolve({
      approvalId: gate1Id,
      idempotencyKey: `idem-g1-edit-${crypto.randomUUID()}`,
      decision: "EDITED",
      editedPayload: {
        narrative_text: "Narasi banding revisi khusus dari pemilik toko.",
        structured_numbers: { total_leakage_idr: 999 }, // must NOT overwrite verified figure
      },
      reviewerNote: "Disesuaikan bahasanya",
    });

    expect(g1Edit.approval.decision).toBe("EDITED");
    expect(g1Edit.approval.final_payload?.narrative_text).toBe(
      "Narasi banding revisi khusus dari pemilik toko."
    );
    expect(
      (g1Edit.approval.final_payload?.structured_numbers as Record<string, unknown>)
        .total_leakage_idr
    ).toBe(1_500_000);
    expect(g1Edit.approval.human_override_diff).toMatchObject({
      narrative_text: {
        after: "Narasi banding revisi khusus dari pemilik toko.",
      },
    });

    const g2Edit = await reviewAndResolve({
      approvalId: gate2Id,
      idempotencyKey: `idem-g2-edit-${crypto.randomUUID()}`,
      decision: "EDITED",
      editedPayload: {
        narrative_text: "Pernyataan pajak PMK 37/2025 telah diverifikasi pemilik.",
        store_profile: {
          store_name: `${TEST_PREFIX} edit-flow-renamed`,
          fictional_npwp: "12.345.678.9-012.000",
          owner_name: "Andi Wijaya (Sintetis)",
          address: "Jl. Sudirman No. 12, Jakarta",
        },
      },
    });

    expect(g2Edit.approval.decision).toBe("EDITED");
    expect(g2Edit.next_gate).toBe("GATE_3_SKU_PRICING");
    expect(g2Edit.approval.human_override_diff).toMatchObject({
      "store_profile.fictional_npwp": {
        before: DEFAULT_STORE_CONTEXT.fictional_npwp,
        after: "12.345.678.9-012.000",
      },
    });

    const pool = getPool();
    const batchAfter = await pool.query(
      `SELECT store_name, store_context FROM settlement_batches WHERE id = $1`,
      [batchId]
    );
    expect(batchAfter.rows[0].store_name).toBe(`${TEST_PREFIX} edit-flow-renamed`);
    expect(batchAfter.rows[0].store_context.fictional_npwp).toBe("12.345.678.9-012.000");
    expect(batchAfter.rows[0].store_context._ingest.canonical_ready).toBe(true);

    const g3Res = await pool.query(
      `SELECT decision FROM hitl_approvals WHERE id = $1`,
      [gate3Id]
    );
    expect(g3Res.rows[0].decision).toBe("ACTIVE_PENDING");

    const chainCheck = await verifyAuditChain(batchId);
    expect(chainCheck.valid).toBe(true);
    expect(chainCheck.checked_count).toBe(2);
  }, 45_000);

  it("rejecting Gate 2 skips PDF generation, logs rejection, and advances Gate 3 to ACTIVE_PENDING", async () => {
    const { batchId, gate1Id, gate2Id, gate3Id } = await seedBatchWithGates("reject-g2");

    await reviewAndResolve({
      approvalId: gate1Id,
      idempotencyKey: `idem-g1-ok-${crypto.randomUUID()}`,
      decision: "APPROVED",
    });

    const rejectRes = await reviewAndResolve({
      approvalId: gate2Id,
      idempotencyKey: `idem-g2-rej-${crypto.randomUUID()}`,
      decision: "REJECTED",
      reviewerNote: "Ditolak sementara menunggu rekap faktur.",
    });

    expect(rejectRes.approval.decision).toBe("REJECTED");
    expect(rejectRes.approval.generated_artifact_url).toBeNull();
    expect(rejectRes.approval.final_payload).toBeNull();
    expect(rejectRes.next_gate).toBe("GATE_3_SKU_PRICING");

    const pool = getPool();
    const g3Res = await pool.query(
      `SELECT decision FROM hitl_approvals WHERE id = $1`,
      [gate3Id]
    );
    expect(g3Res.rows[0].decision).toBe("ACTIVE_PENDING");

    const logsRes = await pool.query(
      `SELECT actor, action_type, payload FROM audit_logs WHERE batch_id = $1 ORDER BY batch_seq ASC`,
      [batchId]
    );
    expect(logsRes.rowCount).toBe(2);
    expect(logsRes.rows[1].actor).toBe("HUMAN_USER");
    expect(logsRes.rows[1].payload.decision).toBe("REJECTED");
    expect(logsRes.rows[1].payload.artifact_generated).toBe(false);

    const chainCheck = await verifyAuditChain(batchId);
    expect(chainCheck.valid).toBe(true);
  }, 45_000);

  it("rejects missing Idempotency-Key with 400 and QUEUED_PENDING gate with 409", async () => {
    const { gate1Id, gate2Id } = await seedBatchWithGates("guards");

    try {
      await reviewAndResolve({
        approvalId: gate1Id,
        idempotencyKey: "   ",
        decision: "APPROVED",
      });
      throw new Error("Should have thrown 400");
    } catch (err) {
      expect(err).toBeInstanceOf(HitlResolutionError);
      expect((err as HitlResolutionError).status).toBe(400);
    }

    try {
      await reviewAndResolve({
        approvalId: gate2Id,
        idempotencyKey: `idem-g2-queued-${crypto.randomUUID()}`,
        decision: "APPROVED",
      });
      throw new Error("Should have thrown 409");
    } catch (err) {
      expect(err).toBeInstanceOf(HitlResolutionError);
      expect((err as HitlResolutionError).status).toBe(409);
    }
  }, 45_000);
});

describe("Formula-injection-safe CSV exporter (Gate 3)", () => {
  it("sanitizeCsvCell neutralizes leading formula characters including after whitespace and applies RFC 4180 quoting", () => {
    expect(sanitizeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(sanitizeCsvCell("+1+1")).toBe("'+1+1");
    expect(sanitizeCsvCell("-2+2")).toBe("'-2+2");
    expect(sanitizeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
    expect(sanitizeCsvCell("\t=HYPERLINK(\"https://evil.example\")")).toBe(
      "\"'\t=HYPERLINK(\"\"https://evil.example\"\")\""
    );
    expect(sanitizeCsvCell("\rformula")).toBe("\"'\rformula\"");
    expect(sanitizeCsvCell("   =1+1")).toBe("'   =1+1");
    expect(sanitizeCsvCell('SKU, "Promo"\nSpecial')).toBe(
      '"SKU, ""Promo""\nSpecial"'
    );
    expect(sanitizeCsvCell("KNS-ROBUSTA-1KG")).toBe("KNS-ROBUSTA-1KG");
  });

  it("formatCsvNumberCell preserves exact integer Rupiah and negative margin bps without formula prefix", () => {
    expect(formatCsvNumberCell(106_000)).toBe("106000");
    expect(formatCsvNumberCell(0)).toBe("0");
    expect(formatCsvNumberCell(-350)).toBe("-350");
    expect(formatCsvNumberCell(1520.9)).toBe("1520");
  });

  it("generateSkuPriceUpdatesCsv emits exact headers, neutralizes string cells, and preserves numeric columns", () => {
    const csv = generateSkuPriceUpdatesCsv([
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        batch_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        approval_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        sku_code: '=CMD("SKU")',
        current_price_idr: 100_000,
        cogs_idr: 78_000,
        current_margin_bps: -350,
        recommended_price_idr: 106_000,
        approved_price_idr: 108_500,
        projected_margin_bps: 1680,
        created_at: "2026-12-25T09:00:00.000Z",
      },
      {
        id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        batch_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        approval_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        sku_code: "KNS-ARABIKA-250G",
        current_price_idr: 80_000,
        cogs_idr: 55_000,
        current_margin_bps: 900,
        recommended_price_idr: 86_500,
        approved_price_idr: 86_500,
        projected_margin_bps: 1525,
        created_at: "2026-12-25T09:00:00.000Z",
      },
    ]);

    const lines = csv.trimEnd().split("\r\n");
    expect(lines[0]).toBe(
      "sku_code,current_price_idr,cogs_idr,current_margin_bps,recommended_price_idr,approved_price_idr,projected_margin_bps,delta_idr,created_at"
    );
    expect(lines[1]).toBe(
      '"\'=CMD(""SKU"")",100000,78000,-350,106000,108500,1680,8500,2026-12-25T09:00:00.000Z'
    );
    expect(lines[2]).toBe(
      "KNS-ARABIKA-250G,80000,55000,900,86500,86500,1525,6500,2026-12-25T09:00:00.000Z"
    );
  });
});

const G3_TEST_PREFIX = "[TEST-HITL-G3]";
const g3CreatedBatchIds: string[] = [];

async function seedGate3Batch(label: string) {
  const pool = getPool();
  const threadId = `test-hitl-g3-${label}-${crypto.randomUUID()}`;
  const skuA = {
    sku_code: "KNS-ROBUSTA-1KG",
    current_price_idr: 100_000,
    cogs_idr: 78_000,
    avg_admin_bps: 400,
    avg_unit_shipping_idr: 8_000,
    current_margin_bps: 1000,
    recommended_price_idr: 106_500,
    projected_margin_bps: computeProjectedMarginBps(106_500, 78_000, 400, 8_000),
  };
  const skuB = {
    sku_code: "=FORMULA-SKU",
    current_price_idr: 50_000,
    cogs_idr: 36_000,
    avg_admin_bps: 325,
    avg_unit_shipping_idr: 6_000,
    current_margin_bps: computeProjectedMarginBps(50_000, 36_000, 325, 6_000),
    recommended_price_idr: 52_000,
    projected_margin_bps: computeProjectedMarginBps(52_000, 36_000, 325, 6_000),
  };

  const storeContext = {
    ...DEFAULT_STORE_CONTEXT,
    store_name: `${G3_TEST_PREFIX} ${label}`,
  };

  const batchRes = await pool.query(
    `INSERT INTO settlement_batches (
       thread_id, preset_type, store_name, marketplace, file_name,
       store_context, total_orders, gross_revenue_idr, detected_leakage_idr, status
     )
     VALUES ($1, 'standard', $2, 'mixed', 'test-g3.csv', $3::jsonb, 10, 1500000, 200000, 'WAITING_HITL')
     RETURNING id`,
    [threadId, `${G3_TEST_PREFIX} ${label}`, JSON.stringify(storeContext)]
  );
  const batchId = String(batchRes.rows[0].id);
  await pool.query("UPDATE settlement_batches SET owner_hash=$2 WHERE id=$1", [batchId, owner]);
  g3CreatedBatchIds.push(batchId);

  for (const sku of [skuA, skuB]) {
    await pool.query(
      `INSERT INTO audit_findings (
         batch_id, transaction_id, finding_type,
         expected_amount_idr, actual_amount_idr, discrepancy_idr,
         regulation_ref, confidence_score, details
       )
       VALUES ($1, NULL, 'MARGIN_EROSION', $2, $3, $4, 'Target Margin UMKM (Lantai 15%)', 1.00, $5::jsonb)`,
      [
        batchId,
        sku.recommended_price_idr,
        sku.current_price_idr,
        Math.max(0, sku.recommended_price_idr - sku.current_price_idr),
        JSON.stringify({
          sku_code: sku.sku_code,
          current_price_idr: sku.current_price_idr,
          cogs_idr: sku.cogs_idr,
          avg_admin_bps: sku.avg_admin_bps,
          avg_unit_shipping_idr: sku.avg_unit_shipping_idr,
          current_margin_bps: sku.current_margin_bps,
          target_margin_bps: 1500,
          recommended_price_idr: sku.recommended_price_idr,
          projected_margin_bps: sku.projected_margin_bps,
        }),
      ]
    );
  }

  const proposedPayload = {
    title: "SKU Price Update — 2 SKU Tererosi",
    structured_numbers: {
      eroded_sku_count: 2,
      sku_items: [skuA, skuB].map((s) => ({
        sku_code: s.sku_code,
        current_price_idr: s.current_price_idr,
        cogs_idr: s.cogs_idr,
        current_margin_bps: s.current_margin_bps,
        recommended_price_idr: s.recommended_price_idr,
        projected_margin_bps: s.projected_margin_bps,
      })),
    },
    narrative_text: "Terdapat 2 SKU dengan margin di bawah 15%.",
    regulation_refs: ["Target Margin UMKM (Lantai 15%)"],
    verifier_status: {
      passed: true,
      diff_idr: 0,
      fallback_used: true,
      source: "deterministic_fallback",
      layer1_checked: 12,
      layer2_checked: 1,
    },
  };

  const gate3Res = await pool.query(
    `INSERT INTO hitl_approvals (batch_id, thread_id, gate_type, proposed_payload, decision)
     VALUES ($1, $2, 'GATE_3_SKU_PRICING', $3::jsonb, 'ACTIVE_PENDING')
     RETURNING id`,
    [batchId, threadId, JSON.stringify(proposedPayload)]
  );

  return {
    batchId,
    threadId,
    gate3Id: String(gate3Res.rows[0].id),
    skuA,
    skuB,
  };
}

describe("Neon PostgreSQL HITL Gate 3 SKU pricing & CSV download integration", () => {
  beforeAll(async () => {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL must be set explicitly for integration tests.");
    }
    await getPool().query("SELECT 1");
  }, 30_000);

  afterAll(async () => {
    const pool = getPool();
    if (g3CreatedBatchIds.length > 0) {
      await pool.query(
        `DELETE FROM settlement_batches WHERE id = ANY($1::uuid[]) AND store_name LIKE $2`,
        [g3CreatedBatchIds, `${G3_TEST_PREFIX}%`]
      );
    }
    await closePool();
  }, 30_000);

  it("approves Gate 3, isolates sku_price_updates per batch, marks batch COMPLETED, replays idempotently, and serves sanitized CSV", async () => {
    const batch1 = await seedGate3Batch("approve-1");
    const batch2 = await seedGate3Batch("approve-2");
    const idemKey = `idem-g3-approve-${crypto.randomUUID()}`;

    const res = await reviewAndResolve({
      approvalId: batch1.gate3Id,
      idempotencyKey: idemKey,
      decision: "APPROVED",
      reviewerNote: "Setuju naikkan harga sesuai lantai margin.",
    });

    expect(res.idempotent_replay).toBe(false);
    expect(res.approval.decision).toBe("APPROVED");
    expect(res.next_gate).toBeNull();
    expect(res.batch_status).toBe("COMPLETED");
    expect(res.download_url).toBe(`/api/v1/documents/${batch1.gate3Id}/download`);

    // Replay duplicate Idempotency-Key
    const replay = await reviewAndResolve({
      approvalId: batch1.gate3Id,
      idempotencyKey: idemKey,
      decision: "APPROVED",
    });
    expect(replay.idempotent_replay).toBe(true);
    expect(replay.batch_status).toBe("COMPLETED");

    const pool = getPool();
    const b1Updates = await pool.query(
      `SELECT sku_code, approved_price_idr, projected_margin_bps, approval_id
       FROM sku_price_updates WHERE batch_id = $1 ORDER BY sku_code ASC`,
      [batch1.batchId]
    );
    expect(b1Updates.rowCount).toBe(2);
    expect(b1Updates.rows.every((r) => String(r.approval_id) === batch1.gate3Id)).toBe(true);

    // Must NOT leak into batch 2
    const b2Updates = await pool.query(
      `SELECT COUNT(*)::int AS cnt FROM sku_price_updates WHERE batch_id = $1`,
      [batch2.batchId]
    );
    expect(b2Updates.rows[0].cnt).toBe(0);

    const b1Status = await pool.query(
      `SELECT status FROM settlement_batches WHERE id = $1`,
      [batch1.batchId]
    );
    expect(b1Status.rows[0].status).toBe("COMPLETED");

    const logsRes = await pool.query(
      `SELECT action_type FROM audit_logs WHERE batch_id = $1 ORDER BY batch_seq ASC`,
      [batch1.batchId]
    );
    expect(logsRes.rowCount).toBe(1);
    expect(logsRes.rows[0].action_type).toBe("GATE_3_APPROVED");

    const chain = await verifyAuditChain(batch1.batchId);
    expect(chain.valid).toBe(true);

    // Verify GET /api/v1/documents/[approvalId]/download serves sanitized CSV
    const csvResp = await downloadDocumentRoute(
      new Request(`http://localhost/api/v1/documents/${batch1.gate3Id}/download`, { headers: { cookie: sessionCookie + "=" + token } }),
      { params: Promise.resolve({ approvalId: batch1.gate3Id }) }
    );
    expect(csvResp.status).toBe(200);
    expect(csvResp.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(csvResp.headers.get("cache-control")).toBe("no-store");
    expect(csvResp.headers.get("content-disposition")).toBe(
      `attachment; filename="settleguard-sku-prices-${batch1.gate3Id.slice(0, 8)}.csv"`
    );
    const csvBody = await csvResp.text();
    expect(csvBody).toContain(
      "sku_code,current_price_idr,cogs_idr,current_margin_bps,recommended_price_idr,approved_price_idr,projected_margin_bps,delta_idr,created_at"
    );
    expect(csvBody).toContain("'=FORMULA-SKU");
    expect(csvBody).toContain("KNS-ROBUSTA-1KG");
  }, 45_000);

  it("edits Gate 3 with server-side margin recomputation, logs per-SKU override diff, and rejects invalid prices with 400", async () => {
    const batch = await seedGate3Batch("edit");
    const editedPriceA = 110_000;
    const expectedMarginA = computeProjectedMarginBps(
      editedPriceA,
      batch.skuA.cogs_idr,
      batch.skuA.avg_admin_bps,
      batch.skuA.avg_unit_shipping_idr
    );

    // Reject non-integer / non-positive override with 400
    await expect(
      reviewAndResolve({
        approvalId: batch.gate3Id,
        idempotencyKey: `idem-g3-bad-${crypto.randomUUID()}`,
        decision: "EDITED",
        editedPayload: { sku_prices: { "KNS-ROBUSTA-1KG": -1000 } },
      })
    ).rejects.toMatchObject({ status: 400 });

    // Reject unknown sku_code override with 400
    await expect(
      reviewAndResolve({
        approvalId: batch.gate3Id,
        idempotencyKey: `idem-g3-unknown-sku-${crypto.randomUUID()}`,
        decision: "EDITED",
        editedPayload: { sku_prices: { "SKU-DOES-NOT-EXIST": 120_000 } },
      })
    ).rejects.toMatchObject({ status: 400 });

    const editedRes = await reviewAndResolve({
      approvalId: batch.gate3Id,
      idempotencyKey: `idem-g3-edit-${crypto.randomUUID()}`,
      decision: "EDITED",
      editedPayload: {
        sku_prices: {
          "KNS-ROBUSTA-1KG": editedPriceA,
        },
        projected_margin_bps: 9999, // spoofed value must be ignored
      },
      reviewerNote: "Naikkan harga Arabika/Robusta premium.",
    });

    expect(editedRes.approval.decision).toBe("EDITED");
    expect(editedRes.batch_status).toBe("COMPLETED");
    expect(editedRes.next_gate).toBeNull();
    expect(editedRes.approval.human_override_diff).toMatchObject({
      "sku_prices.KNS-ROBUSTA-1KG.approved_price_idr": {
        before: batch.skuA.recommended_price_idr,
        after: editedPriceA,
      },
      "sku_prices.KNS-ROBUSTA-1KG.projected_margin_bps": {
        before: batch.skuA.projected_margin_bps,
        after: expectedMarginA,
      },
    });

    const pool = getPool();
    const rowA = await pool.query(
      `SELECT approved_price_idr, projected_margin_bps
       FROM sku_price_updates WHERE batch_id = $1 AND sku_code = 'KNS-ROBUSTA-1KG'`,
      [batch.batchId]
    );
    expect(Number(rowA.rows[0].approved_price_idr)).toBe(editedPriceA);
    expect(Number(rowA.rows[0].projected_margin_bps)).toBe(expectedMarginA);

    const logsRes = await pool.query(
      `SELECT action_type, payload FROM audit_logs WHERE batch_id = $1`,
      [batch.batchId]
    );
    expect(logsRes.rowCount).toBe(1);
    expect(logsRes.rows[0].action_type).toBe("GATE_3_EDITED");
    expect(logsRes.rows[0].payload.human_override_diff).toMatchObject({
      "sku_prices.KNS-ROBUSTA-1KG.approved_price_idr": {
        before: batch.skuA.recommended_price_idr,
        after: editedPriceA,
      },
    });

    const chain = await verifyAuditChain(batch.batchId);
    expect(chain.valid).toBe(true);
  }, 45_000);

  it("rejecting Gate 3 writes zero sku_price_updates, logs rejection, and marks batch COMPLETED", async () => {
    const batch = await seedGate3Batch("reject");

    const rejRes = await reviewAndResolve({
      approvalId: batch.gate3Id,
      idempotencyKey: `idem-g3-reject-${crypto.randomUUID()}`,
      decision: "REJECTED",
      reviewerNote: "Tahan harga saat promo musiman.",
    });

    expect(rejRes.approval.decision).toBe("REJECTED");
    expect(rejRes.approval.final_payload).toBeNull();
    expect(rejRes.approval.generated_artifact_url).toBeNull();
    expect(rejRes.next_gate).toBeNull();
    expect(rejRes.batch_status).toBe("COMPLETED");

    const pool = getPool();
    const updates = await pool.query(
      `SELECT COUNT(*)::int AS cnt FROM sku_price_updates WHERE batch_id = $1`,
      [batch.batchId]
    );
    expect(updates.rows[0].cnt).toBe(0);

    const statusRes = await pool.query(
      `SELECT status FROM settlement_batches WHERE id = $1`,
      [batch.batchId]
    );
    expect(statusRes.rows[0].status).toBe("COMPLETED");

    const logsRes = await pool.query(
      `SELECT action_type, payload FROM audit_logs WHERE batch_id = $1`,
      [batch.batchId]
    );
    expect(logsRes.rowCount).toBe(1);
    expect(logsRes.rows[0].action_type).toBe("GATE_3_REJECTED");
    expect(logsRes.rows[0].payload.artifact_generated).toBe(false);

    const chain = await verifyAuditChain(batch.batchId);
    expect(chain.valid).toBe(true);
  }, 45_000);
});
