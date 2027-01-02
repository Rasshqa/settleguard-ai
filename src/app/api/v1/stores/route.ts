import { NextResponse } from "next/server";
import { z } from "zod";
import { getPool } from "@/lib/db/pool";
import { merchantIdentity, sessionHash } from "@/lib/session";
import { AccessError, emailSchema, endpoint, origin, readJson, transaction } from "@/lib/merchant/http";

const store_id = z.string().uuid();
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), name: z.string().trim().min(1).max(128) }).strict(),
  z.object({ action: z.literal("select"), store_id }).strict(),
  z.object({ action: z.literal("grant"), store_id, email: emailSchema,
    role: z.enum(["Owner", "Accountant", "Viewer"]) }).strict(),
  z.object({ action: z.literal("revoke"), store_id, email: emailSchema }).strict(),
]);

export async function GET(request: Request) {
  return endpoint(async () => {
    origin();
    const user = await merchantIdentity(sessionHash(request));
    if (!user) throw new AccessError(401);
    const stores = await getPool().query(
      `SELECT st.id, st.name, m.role FROM store_memberships m
       JOIN merchant_stores st ON st.id=m.store_id WHERE m.user_id=$1 ORDER BY st.name, st.id`, [user.id]
    );
    return NextResponse.json({ stores: stores.rows, active_store_id: user.store_id });
  });
}

export async function POST(request: Request) {
  return endpoint(async () => {
    const data = await readJson(request, command);
    const hash = sessionHash(request);
    return transaction(async db => {
      const session = await db.query(
        `SELECT user_id,store_id FROM merchant_sessions WHERE token_hash=$1 AND expires_at>now() FOR UPDATE`, [hash]
      );
      const actor = session.rows[0]?.user_id;
      if (!actor) throw new AccessError(401);
      if (data.action === "create" || data.action === "select") {
        let storeId: string;
        if (data.action === "create") {
          const store = await db.query("INSERT INTO merchant_stores(name) VALUES ($1) RETURNING id", [data.name]);
          storeId = store.rows[0].id;
          await db.query("INSERT INTO store_memberships(store_id,user_id,role) VALUES ($1,$2,'Owner')", [storeId, actor]);
        } else {
          storeId = data.store_id;
          const access = await db.query("SELECT 1 FROM store_memberships WHERE store_id=$1 AND user_id=$2 FOR SHARE", [storeId, actor]);
          if (!access.rowCount) throw new AccessError(404);
        }
        await db.query("UPDATE merchant_sessions SET store_id=$1 WHERE token_hash=$2", [storeId, hash]);
        return data.action === "create" ? NextResponse.json({ store_id: storeId }, { status: 201 })
          : new NextResponse(null, { status: 204 });
      }

      if (session.rows[0].store_id !== data.store_id) throw new AccessError(404);
      const owner = await db.query(
        "SELECT 1 FROM store_memberships WHERE store_id=$1 AND user_id=$2 AND role='Owner' FOR SHARE",
        [data.store_id, actor]
      );
      if (!owner.rowCount) throw new AccessError(404);
      const target = await db.query("SELECT id FROM merchant_users WHERE email=$1 AND verified_at IS NOT NULL", [data.email]);
      const member = target.rows[0]?.id;
      if (!member) throw new AccessError(404);
      if (member === actor) throw new AccessError(409);
      if (data.action === "grant") {
        await db.query(
          `INSERT INTO store_memberships(store_id,user_id,role) VALUES ($1,$2,$3)
           ON CONFLICT (store_id,user_id) DO UPDATE SET role=EXCLUDED.role`,
          [data.store_id, member, data.role]
        );
      } else {
        const result = await db.query("DELETE FROM store_memberships WHERE store_id=$1 AND user_id=$2",
          [data.store_id, member]);
        if (!result.rowCount) throw new AccessError(404);
        await db.query("UPDATE merchant_sessions SET store_id=NULL WHERE user_id=$1 AND store_id=$2", [member, data.store_id]);
      }
      return new NextResponse(null, { status: 204 });
    });
  });
}
