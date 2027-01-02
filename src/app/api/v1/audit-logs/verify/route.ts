import { requestScope } from "@/lib/session";
import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyAuditChain } from "@/lib/audit/hash-chain";
import { getPool } from "@/lib/db/pool";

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

    const result = await verifyAuditChain(batchId);
    return NextResponse.json(result);
  } catch {
    console.error("[GET /api/v1/audit-logs/verify] Unexpected error:");
    return NextResponse.json(
      { error: "Terjadi kesalahan internal saat memverifikasi Audit Chain." },
      { status: 500 }
    );
  }
}
