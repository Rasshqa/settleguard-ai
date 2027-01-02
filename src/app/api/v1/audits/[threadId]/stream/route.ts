import { getPool } from "@/lib/db/pool";
import { requestScope } from "@/lib/session";
import { progressFrame, type AgentSseEvent } from "@/lib/agent/events";
import { runAuditPipelineWithEvents } from "@/lib/agent/graph";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

function encodeSseFrame(event: AgentSseEvent): string {
  return `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ threadId: string }> }
) {
  const { threadId } = await context.params;
  if (!threadId || !threadId.trim()) {
    return new Response(
      JSON.stringify({ error: "Parameter threadId wajib diisi." }),
      {
        status: 400,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  const owner = await requestScope(_request, "prepare");
  if (!owner || !/^[a-zA-Z0-9_-]{1,128}$/.test(threadId) || !(await getPool().query(
    "SELECT 1 FROM settlement_batches WHERE thread_id=$1 AND owner_hash=$2", [threadId, owner]
  )).rowCount) return Response.json({ error: "Batch tidak ditemukan." }, { status: 404 });

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;

      const send = (event: AgentSseEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(encodeSseFrame(progressFrame(threadId, event))));
        } catch {
          closed = true;
        }
      };

      try {
        await runAuditPipelineWithEvents(threadId, send, owner);
      } catch {
        send({
          type: "error",
          message:
            "Gagal menjalankan SSE stream audit.",
          timestamp: new Date().toISOString(),
        });
      } finally {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Stream already closed by client disconnect
          }
        }
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "private, no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
