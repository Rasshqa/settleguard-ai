import { NextResponse } from "next/server";
import { endpoint, origin } from "@/lib/merchant/http";
import { finishGoogle } from "@/lib/merchant/google";

export async function GET(request: Request) {
  const result = await endpoint(() => finishGoogle(request));
  if (!request.headers.get("accept")?.includes("text/html")) return result;
  return endpoint(async () => {
    // Never echo the provider code, state, or a caller-supplied return URL.
    const response = NextResponse.redirect(origin() + (result.ok ? "/workspace" : "/workspace?auth=failed"), 303);
    response.headers.set("Referrer-Policy", "no-referrer");
    if (result.ok) {
      for (const cookie of result.headers.getSetCookie()) response.headers.append("Set-Cookie", cookie);
    }
    return response;
  });
}
