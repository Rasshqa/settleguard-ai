import { requestOwner } from "@/lib/session";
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
  decision: z.enum(["APPROVED", "EDITED", "REJECTED"]),
  edited_payload: z.record(z.string(), z.unknown()).optional(),
  reviewer_note: z.string().max(1000).optional(),
});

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
    bodyJson = await request.json();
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
    const result = await resolveHitlGate({
      approvalId,
      owner: requestOwner(request),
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
