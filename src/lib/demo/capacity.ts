import type { PoolClient } from "pg";

// Call only inside the non-store upload transaction at READ COMMITTED.
// Keep the lock until the batch AND audit log commit or roll back together.
export async function guestSlotAvailable(client: PoolClient) {
  const raw = process.env.SG_GUEST_BATCH_LIMIT ?? "250";
  if (!/^(?:[1-9]\d{0,3}|10000)$/.test(raw)) return false;

  // Separate statement: a waiter needs a fresh snapshot after acquiring the lock.
  await client.query("SELECT pg_advisory_xact_lock(1936156001, 58)");
  const full = await client.query(
    "SELECT 1 FROM settlement_batches WHERE store_id IS NULL LIMIT 1 OFFSET $1",
    [Number(raw) - 1]
  );
  return full.rowCount === 0;
}
