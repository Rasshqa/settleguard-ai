import { requestScope } from "@/lib/session";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getBatchAuditLogs } from "@/lib/audit/hash-chain";
import { getPool } from "@/lib/db/pool";
import type { AuditChainSummary } from "@/lib/domain/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BatchIdQuerySchema = z.string().uuid();

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const rawBatchId = url.searchParams.get("batch_id");
    const parsed = BatchIdQuerySchema.safeParse(rawBatchId);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Parameter query batch_id harus berupa UUID yang valid." },
        { status: 400 }
      );
    }

    const batchId = parsed.data;
    const pool = getPool();
    const batchCheck = await pool.query(
      `SELECT id FROM settlement_batches WHERE id = $1 AND owner_hash = $2 LIMIT 1`,
      [batchId, await requestScope(request)]
    );

    if (batchCheck.rowCount === 0) {
      return NextResponse.json(
        { error: "Settlement Batch tidak ditemukan." },
        { status: 404 }
      );
    }

    const entries = await getBatchAuditLogs(batchId);
    const latest = entries[entries.length - 1];
    const summary: AuditChainSummary = {
      entry_count: entries.length,
      latest_seq: latest ? latest.batch_seq : 0,
      latest_hash: latest ? latest.curr_hash : null,
    };

    return NextResponse.json({
      batch_id: batchId,
      entries,
      summary,
    });
  } catch {
    console.error("[GET /api/v1/audit-logs] Unexpected error:");
    return NextResponse.json(
      { error: "Terjadi kesalahan internal saat memuat Audit Chain." },
      { status: 500 }
    );
  }
}
