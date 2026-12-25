import crypto from "node:crypto";
import type { PoolClient } from "pg";
import { getPool } from "@/lib/db/pool";
import type { AuditActor, AuditLogEntry } from "@/lib/domain/types";

export const GENESIS_HASH = "GENESIS";

export interface AuditChainVerificationResult {
  valid: boolean;
  batch_id: string;
  checked_count: number;
  broken_at_seq: number | null;
  expected_hash?: string;
  actual_hash?: string;
  reason?: string;
}

export class SettlementBatchNotFoundError extends Error {
  readonly batchId: string;

  constructor(batchId: string) {
    super(`Settlement Batch tidak ditemukan: ${batchId}`);
    this.name = "SettlementBatchNotFoundError";
    this.batchId = batchId;
  }
}

export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) {
    return "null";
  }

  if (value instanceof Date) {
    return JSON.stringify(value.toISOString());
  }

  if (Array.isArray(value)) {
    const items = value.map((item) =>
      item === undefined ? "null" : canonicalJson(item)
    );
    return `[${items.join(",")}]`;
  }

  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    const parts: string[] = [];

    for (const key of keys) {
      const propValue = record[key];
      if (propValue === undefined) {
        continue;
      }
      parts.push(`${JSON.stringify(key)}:${canonicalJson(propValue)}`);
    }

    return `{${parts.join(",")}}`;
  }

  return JSON.stringify(value);
}

export function computeAuditHash(
  prevHash: string,
  batchSeq: number,
  actor: AuditActor,
  actionType: string,
  payload: Record<string, unknown>
): string {
  const input = `${prevHash}|${batchSeq}|${actor}|${actionType}|${canonicalJson(payload)}`;
  return crypto.createHash("sha256").update(input).digest("hex");
}

function toIsoTimestamp(value: unknown): string {
  if (value instanceof Date) {
    return value.toISOString();
  }
  return String(value ?? new Date().toISOString());
}

function mapAuditLogRow(row: Record<string, unknown>): AuditLogEntry {
  const payload =
    row.payload && typeof row.payload === "object" && !Array.isArray(row.payload)
      ? (row.payload as Record<string, unknown>)
      : {};

  return {
    seq_id: Number(row.seq_id),
    batch_id: String(row.batch_id),
    batch_seq: Number(row.batch_seq),
    actor: row.actor as AuditActor,
    action_type: String(row.action_type),
    payload,
    prev_hash: String(row.prev_hash),
    curr_hash: String(row.curr_hash),
    created_at: toIsoTimestamp(row.created_at),
  };
}

async function appendWithClient(
  client: PoolClient,
  batchId: string,
  actor: AuditActor,
  actionType: string,
  payload: Record<string, unknown>
): Promise<AuditLogEntry> {
  // Serialize concurrent appends strictly per Settlement Batch.
  const lockRes = await client.query(
    `SELECT id FROM settlement_batches WHERE id = $1 FOR UPDATE`,
    [batchId]
  );

  if (lockRes.rowCount === 0) {
    throw new SettlementBatchNotFoundError(batchId);
  }

  const prevRes = await client.query(
    `SELECT batch_seq, curr_hash
     FROM audit_logs
     WHERE batch_id = $1
     ORDER BY batch_seq DESC
     LIMIT 1`,
    [batchId]
  );

  const prev = prevRes.rows[0] as
    | { batch_seq: number | string; curr_hash: string }
    | undefined;
  const batchSeq = prev ? Number(prev.batch_seq) + 1 : 1;
  const prevHash = prev ? String(prev.curr_hash) : GENESIS_HASH;
  const serializedPayload = canonicalJson(payload);
  const normalizedPayload = JSON.parse(serializedPayload) as Record<
    string,
    unknown
  >;
  const currHash = computeAuditHash(
    prevHash,
    batchSeq,
    actor,
    actionType,
    normalizedPayload
  );

  const insertRes = await client.query(
    `INSERT INTO audit_logs (
       batch_id, batch_seq, actor, action_type, payload, prev_hash, curr_hash
     )
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
     RETURNING seq_id, batch_id, batch_seq, actor, action_type, payload, prev_hash, curr_hash, created_at`,
    [
      batchId,
      batchSeq,
      actor,
      actionType,
      serializedPayload,
      prevHash,
      currHash,
    ]
  );

  return mapAuditLogRow(insertRes.rows[0] as Record<string, unknown>);
}

export async function appendAuditChainLog(
  batchId: string,
  actor: AuditActor,
  actionType: string,
  payload: Record<string, unknown>,
  client?: PoolClient
): Promise<AuditLogEntry> {
  if (client) {
    return appendWithClient(client, batchId, actor, actionType, payload);
  }

  const pool = getPool();
  const pooledClient = await pool.connect();
  try {
    await pooledClient.query("BEGIN");
    const entry = await appendWithClient(
      pooledClient,
      batchId,
      actor,
      actionType,
      payload
    );
    await pooledClient.query("COMMIT");
    return entry;
  } catch (error) {
    await pooledClient.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    pooledClient.release();
  }
}

export async function getBatchAuditLogs(
  batchId: string
): Promise<AuditLogEntry[]> {
  const pool = getPool();
  const res = await pool.query(
    `SELECT seq_id, batch_id, batch_seq, actor, action_type, payload, prev_hash, curr_hash, created_at
     FROM audit_logs
     WHERE batch_id = $1
     ORDER BY batch_seq ASC`,
    [batchId]
  );

  return res.rows.map((row) => mapAuditLogRow(row as Record<string, unknown>));
}

export async function verifyAuditChain(
  batchId: string
): Promise<AuditChainVerificationResult> {
  const entries = await getBatchAuditLogs(batchId);
  let expectedPrevHash = GENESIS_HASH;
  let expectedSeq = 1;

  for (const entry of entries) {
    if (entry.batch_seq !== expectedSeq) {
      return {
        valid: false,
        batch_id: batchId,
        checked_count: expectedSeq - 1,
        broken_at_seq: entry.batch_seq,
        expected_hash: expectedPrevHash,
        actual_hash: entry.prev_hash,
        reason: `Urutan batch_seq terputus: diharapkan #${expectedSeq}, ditemukan #${entry.batch_seq}.`,
      };
    }

    if (entry.prev_hash !== expectedPrevHash) {
      return {
        valid: false,
        batch_id: batchId,
        checked_count: expectedSeq - 1,
        broken_at_seq: entry.batch_seq,
        expected_hash: expectedPrevHash,
        actual_hash: entry.prev_hash,
        reason: `Tautan prev_hash pada entri #${entry.batch_seq} tidak cocok dengan hash sebelumnya.`,
      };
    }

    const recomputedHash = computeAuditHash(
      entry.prev_hash,
      entry.batch_seq,
      entry.actor,
      entry.action_type,
      entry.payload
    );

    if (entry.curr_hash !== recomputedHash) {
      return {
        valid: false,
        batch_id: batchId,
        checked_count: expectedSeq - 1,
        broken_at_seq: entry.batch_seq,
        expected_hash: recomputedHash,
        actual_hash: entry.curr_hash,
        reason: `Hash SHA-256 pada entri #${entry.batch_seq} tidak cocok — payload atau metadata telah dimodifikasi.`,
      };
    }

    expectedPrevHash = entry.curr_hash;
    expectedSeq += 1;
  }

  return {
    valid: true,
    batch_id: batchId,
    checked_count: entries.length,
    broken_at_seq: null,
  };
}
