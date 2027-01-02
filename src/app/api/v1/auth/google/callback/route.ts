import { endpoint } from "@/lib/merchant/http";
import { finishGoogle } from "@/lib/merchant/google";

export async function GET(request: Request) {
  return endpoint(() => finishGoogle(request));
}
