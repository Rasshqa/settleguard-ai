import Link from "next/link";
import { ShieldCheck } from "lucide-react";

export function Brand({ dark = false }: { dark?: boolean }) {
  return (
    <Link
      href="/"
      className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md text-[1.12rem] font-extrabold tracking-[-0.04em] focus-visible:outline-2 focus-visible:outline-offset-4 sm:text-[1.38rem]"
    >
      <ShieldCheck className="size-9 fill-lime stroke-ink sm:size-10" strokeWidth={2.3} aria-hidden />
      <span className={dark ? "text-white" : "text-ink"}>SettleGuard AI</span>
    </Link>
  );
}
