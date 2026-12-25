import crypto from "node:crypto";
import dotenv from "dotenv";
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

dotenv.config({ path: ".env.local" });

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
      throw new Error("DATABASE_URL must be set in .env.local for integration tests.");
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
    await pool.query(
      `DELETE FROM settlement_batches WHERE store_name LIKE $1`,
      [`${TEST_PREFIX}%`]
    );
    await closePool();
  }, 30_000);

  it("approves Gate 1, advances Gate 2 to ACTIVE_PENDING, replays duplicate Idempotency-Key safely, and rejects cross-gate key reuse", async () => {
    const { batchId, gate1Id, gate2Id } = await seedBatchWithGates("approve-replay");
    const idemKey = `idem-g1-approve-${crypto.randomUUID()}`;

    const first = await resolveHitlGate({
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
    const replay = await resolveHitlGate({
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
      resolveHitlGate({
        approvalId: gate2Id,
        idempotencyKey: idemKey,
        decision: "APPROVED",
      })
    ).rejects.toMatchObject({ status: 409 });
  }, 45_000);

  it("edits Gate 1 with exact human_override_diff logged, then edits Gate 2 store_profile preserving _ingest, then tests Gate 2 rejection in separate batch", async () => {
    const { batchId, gate1Id, gate2Id, gate3Id } = await seedBatchWithGates("edit-flow");

    const g1Edit = await resolveHitlGate({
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

    const g2Edit = await resolveHitlGate({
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

    await resolveHitlGate({
      approvalId: gate1Id,
      idempotencyKey: `idem-g1-ok-${crypto.randomUUID()}`,
      decision: "APPROVED",
    });

    const rejectRes = await resolveHitlGate({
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
      await resolveHitlGate({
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
      await resolveHitlGate({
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
