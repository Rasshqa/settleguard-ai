import { boundedBody } from "@/lib/upload/body";
import { activeJury, budget, juryOrigin } from "@/lib/demo/jury-session";
import { sessionCookie, requestOwner, sessionHash, browserCookies, merchantCookie } from "@/lib/session";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  HitlResolutionError,
  resolveHitlGate,
} from "@/lib/hitl/resolve-gate";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const ResolveRequestSchema = z.object({
  revision_hash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  proposal_hash: z.string().regex(/^[a-f0-9]{64}$/),
  proposal_version: z.number().int().positive(),
  decision: z.enum(["APPROVED", "EDITED", "REJECTED"]),
  edited_payload: z.object({
    narrative_text: z.string().trim().min(1).max(8000).optional(),
    store_profile: z.object({
      store_name: z.string().min(1).max(128), fictional_npwp: z.string().max(64),
      owner_name: z.string().min(1).max(128), address: z.string().min(1).max(255),
    }).strict().optional(),
    sku_prices: z.record(z.string().min(1).max(128), z.number().int().positive().max(1e11)).optional(),
    items: z.array(z.object({ sku_code: z.string().min(1), approved_price_idr: z.number().int().positive().max(1e11) }).strict()).max(200).optional(),
  }).strict().optional(),
  reviewer_note: z.string().max(1000).optional(),
}).strict().refine(v => (v.decision === "EDITED") === Boolean(v.edited_payload));

export async function POST(
  request: Request,
  context: { params: Promise<{ approvalId: string }> }
) {
  const { approvalId } = await context.params;
  const idempotencyKey = request.headers.get("idempotency-key")?.trim() ?? "";

  if (!idempotencyKey) {
    return NextResponse.json(
      { error: "Header Idempotency-Key wajib diisi." },
      { status: 400 }
    );
  }

  let bodyJson: unknown;
  try {
    const body = await boundedBody(request, 128 * 1024);
    if (!body) return NextResponse.json({ error: "Keputusan terlalu besar." }, { status: 413 });
    bodyJson = await body.json();
  } catch {
    return NextResponse.json(
      { error: "Body JSON tidak valid." },
      { status: 400 }
    );
  }

  const parsed = ResolveRequestSchema.safeParse(bodyJson);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Data persetujuan yang dikirim belum lengkap atau tidak valid.",
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  try {
    const merchant = browserCookies(request).has(merchantCookie);
    if (merchant && (!process.env.MERCHANT_ORIGIN || request.headers.get("origin") !== process.env.MERCHANT_ORIGIN)) {
      return NextResponse.json({ error: "Asal permintaan tidak valid." }, { status: 403 });
    }
    const token = browserCookies(request).get(sessionCookie)?.value;
    let owner = merchant ? null : requestOwner(request);
    if (!merchant && token?.startsWith("jury.")) {
      owner = await activeJury(token);
      if (!owner || !juryOrigin(request) || parsed.data.edited_payload || parsed.data.reviewer_note ||
          !/^[a-zA-Z0-9_-]{1,100}$/.test(idempotencyKey))
        return NextResponse.json({error:"Demo hanya menerima persetujuan atau penolakan tanpa catatan."}, {status:403});
      if (!await budget("review", owner)) return new Response(null, {status:429});
    }
    const result = await resolveHitlGate({
      approvalId,
      owner,
      merchantSession: merchant ? sessionHash(request) : undefined,
      revisionHash: parsed.data.revision_hash,
      proposalHash: parsed.data.proposal_hash,
      proposalVersion: parsed.data.proposal_version,
      idempotencyKey,
      decision: parsed.data.decision,
      editedPayload: parsed.data.edited_payload,
      reviewerNote: parsed.data.reviewer_note,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof HitlResolutionError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }

    console.error("[API] HITL resolve error:");
    return NextResponse.json(
      { error: "Terjadi kendala saat menyimpan keputusan Anda. Silakan coba lagi." },
      { status: 500 }
    );
  }
}
