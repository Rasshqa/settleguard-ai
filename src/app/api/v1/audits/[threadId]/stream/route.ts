import type { AgentSseEvent } from "@/lib/agent/events";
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

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;

      const send = (event: AgentSseEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(encodeSseFrame(event)));
        } catch {
          closed = true;
        }
      };

      try {
        await runAuditPipelineWithEvents(threadId.trim(), send);
      } catch (error) {
        send({
          type: "error",
          message:
            error instanceof Error
              ? error.message
              : "Gagal menjalankan SSE stream audit.",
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
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
