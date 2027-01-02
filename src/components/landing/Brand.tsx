import Link from "next/link";
import Image from "next/image";

export function Brand({ dark = false }: { dark?: boolean }) {
  return (
    <Link
      href="/"
      className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md text-[1.12rem] font-extrabold tracking-[-0.04em] focus-visible:outline-2 focus-visible:outline-offset-4 sm:text-[1.38rem]"
    >
      <Image
        src="/settleguard-logo.png"
        width={40}
        height={40}
        alt=""
        className={`size-9 shrink-0 object-contain sm:size-10 ${dark ? "rounded-md bg-cream" : ""}`}
      />
      <span className={dark ? "text-white" : "text-ink"}>SettleGuard AI</span>
    </Link>
  );
}
