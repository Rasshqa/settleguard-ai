import { endpoint } from "@/lib/merchant/http";
import { beginGoogle } from "@/lib/merchant/google";

export async function POST(request: Request) {
  return endpoint(() => beginGoogle(request));
}
