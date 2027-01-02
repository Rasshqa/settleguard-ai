import Image from "next/image";
import { ArrowDown, BadgePercent, ChartNoAxesCombined, PackageCheck, ReceiptText, RotateCcw, Truck } from "lucide-react";
import { DemoLaunchButton } from "./DemoLaunchButton";

const features = [
  { Icon: BadgePercent, label: "Biaya admin", detail: "Bandingkan potongan" },
  { Icon: RotateCcw, label: "Retur COD", detail: "Telusuri biaya retur" },
  { Icon: Truck, label: "Ongkos kirim", detail: "Cocokkan berat paket" },
  { Icon: ChartNoAxesCombined, label: "Margin produk", detail: "Cek laba per produk" },
];

export function HeroSection() {
  return (
    <section aria-labelledby="hero-title">
      <div className="mx-auto grid max-w-[1248px] items-center gap-8 px-5 pt-12 pb-11 sm:px-8 md:grid-cols-[1.13fr_1fr] md:gap-3 md:py-16 lg:py-[clamp(4rem,6.3vw,6rem)]">
        <div>
          <p className="mb-5 flex items-center gap-2.5 text-xs font-bold tracking-[0.11em] uppercase lg:mb-6 lg:text-[13px]">
            <ReceiptText className="size-5 -rotate-12" strokeWidth={2.2} aria-hidden />
            Audit toko online
          </p>
          <h1 id="hero-title" className="text-[clamp(2.2rem,11.5vw,4.4rem)] leading-[1.08] font-extrabold tracking-[-0.045em] md:text-[clamp(2.6rem,5.25vw,4.4rem)] xl:text-[4.65rem]">
            Ke mana larinya<br />
            <span className="relative isolate inline-block">
              uang tokomu?
              <svg aria-hidden="true" viewBox="0 0 460 34" preserveAspectRatio="none"
                className="absolute -bottom-[0.18em] -left-[1%] -z-10 h-[0.43em] w-[102%] fill-[#dbf75f]">
                <path d="M1 17Q188 -10 454 9L449 14L460 18L428 19L440 23Q245 11 4 34L18 27L0 26L10 21Z" />
              </svg>
            </span>
          </h1>
          <p className="mt-7 max-w-[29em] text-[1rem] leading-[1.65] font-medium text-[#494943] sm:text-[1.06rem] md:text-base lg:mt-9 lg:text-[1.15rem]">
            Cek potongan biaya admin, ongkir retur, dan margin produk dari laporan penjualan Shopee dan TikTok Shop.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-2 sm:gap-x-7 lg:mt-9">
            <a className="launch-demo px-5 text-sm lg:px-7 lg:text-base" href="/demo">Coba Demo</a>
            <DemoLaunchButton
              label="Coba data contoh"
              loadingLabel="Memuat..."
              className="launch-demo px-5 text-sm lg:px-7 lg:text-base"
            />
            <a href="#cara-kerja" className="group inline-flex min-h-11 items-center gap-2 text-sm font-bold underline-offset-4 hover:underline lg:text-base">
              Cara kerja
              <ArrowDown className="size-[18px] transition-transform motion-safe:group-hover:translate-y-1" aria-hidden />
            </a>
          </div>
          <p className="mt-5 flex items-center gap-1.5 text-xs font-medium text-muted sm:text-[13px]">
            <PackageCheck className="size-4" aria-hidden />
            25 pesanan simulasi · Tanpa daftar
          </p>
        </div>

        <Image
          src="/settleguard-mascot.webp"
          alt="Kucing penjaga toko memeriksa struk penjualan dengan kaca pembesar."
          priority
          width={1337}
          height={1176}
          className="mx-auto h-auto w-[90%] max-w-sm select-none md:mr-0 md:w-full md:max-w-[33rem]"
        />
      </div>
      <div className="border-y border-ink bg-charcoal text-cream">
        <ul aria-label="Yang diperiksa" className="mx-auto grid max-w-[1248px] grid-cols-2 gap-y-6 px-5 py-7 sm:px-8 md:grid-cols-4 md:py-9">
          {features.map(({ Icon, label, detail }) => (
            <li key={label} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3.5 md:justify-center md:gap-2 md:border-l md:border-white/20 md:first:justify-start md:first:border-0 md:last:justify-end lg:gap-4">
              <Icon className="size-7 shrink-0 text-lime lg:size-9" strokeWidth={1.7} aria-hidden />
              <div>
                <h2 className="text-sm font-bold tracking-tight lg:text-lg">{label}</h2>
                <p className="mt-1 text-xs text-zinc-300 lg:text-sm">{detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
