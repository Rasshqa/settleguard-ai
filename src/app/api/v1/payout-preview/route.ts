import { NextResponse } from "next/server";
import { sessionHash, storeActor } from "@/lib/session";
import { AccessError, endpoint, origin, throttle } from "@/lib/merchant/http";
import { boundedBody } from "@/lib/upload/body";
import { MAX_TOTAL_REQUEST_BYTES } from "@/lib/upload/parse";
import { MAX_SPREADSHEET_BYTES, reportTable, SheetError } from "@/lib/upload/detail-sheet";
import { reportSource } from "@/lib/upload/report-source";
import { comparePayouts } from "@/lib/upload/payout";

async function read(file: FormDataEntryValue | null) {
  if (!(file instanceof File)) throw new AccessError(400);
  if (file.size > MAX_SPREADSHEET_BYTES) throw new AccessError(413);
  const source = reportSource(file, false);
  if (!source || source.format === "xlsx") throw new SheetError("Pilih CSV, TSV atau TXT bertab.");
  return reportTable(new Uint8Array(await file.arrayBuffer()), undefined, 5, source.format);
}

export function POST(request: Request) {
  return endpoint(async () => {
    if (request.headers.get("origin") !== origin()) throw new AccessError(403);
    const actor = await storeActor(sessionHash(request), "prepare");
    if (!actor || actor.store_id !== request.headers.get("x-store-id")) throw new AccessError(403);
    await throttle(request);
    if (request.headers.get("content-type")?.split(";")[0] !== "multipart/form-data") throw new AccessError(415);
    const body = await boundedBody(request, MAX_TOTAL_REQUEST_BYTES - 1);
    if (!body) throw new AccessError(413);
    const form = await body.formData().catch(() => null);
    if (!form || Array.from(form.keys()).length !== 2 || !form.has("payout") || !form.has("bank"))
      throw new AccessError(400);
    try {
      return NextResponse.json(comparePayouts(await read(form.get("payout")), await read(form.get("bank"))));
    } catch (error) {
      if (error instanceof SheetError) return NextResponse.json({ error: error.message }, { status: 400 });
      throw error;
    }
  });
}
