import { Files, FileSpreadsheet, ShieldCheck } from "lucide-react";
import { Brand } from "@/components/landing/Brand";
import { DemoLaunchButton } from "@/components/landing/DemoLaunchButton";
import { allowsLocalImport } from "@/lib/upload/local-import";
import { MotionProvider } from "@/components/landing/LandingMotionProvider";
import UploadWorkspaceForm from "@/components/workspace/UploadWorkspaceForm";
import { providers } from "@/lib/merchant/providers";
import MerchantReport from "@/components/workspace/MerchantReport";

export const dynamic = "force-dynamic";

const examples = [
  {
    title: "Laporan standar",
    detail: "25 pesanan",
    description: "Periksa potongan admin, retur COD, dan selisih ongkir dengan tiga foto bukti. Mulai di sini untuk melihat alur lengkap.",
    preset: "standard",
    Icon: FileSpreadsheet,
  },
  {
    title: "Variasi kolom",
    detail: "12 pesanan",
    description: "Cek pesanan dengan judul kolom berbeda dan lihat temuan yang butuh bukti tambahan.",
    preset: "schema_drift",
    Icon: Files,
  },
] as const;

export default async function WorkspaceEntryPage({ searchParams }: { searchParams: Promise<{ auth?: string }> }) {
  const merchant = Boolean(process.env.MERCHANT_ORIGIN);
  const localImport = !merchant && allowsLocalImport();
  return (
    <MotionProvider>
      <div className="min-h-screen bg-cream text-ink">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:inline-flex focus:min-h-[44px] focus:items-center focus:rounded-full focus:bg-charcoal focus:px-4 focus:text-sm focus:font-semibold focus:text-lime focus:outline-none focus:ring-2 focus:ring-lime"
        >
          Langsung ke konten utama
        </a>
        <header className="border-b border-ink/20">
          <div className="mx-auto flex h-[68px] max-w-[1248px] items-center justify-between gap-2 px-5 sm:h-20 sm:px-8">
            <Brand />
            <span className="flex items-center gap-2 text-xs font-semibold sm:text-sm">
              <ShieldCheck className="size-5" aria-hidden />
              {merchant ? "Ruang kerja" : "Sesi demo"}
            </span>
          </div>
        </header>

        <main
          id="main-content"
          className="mx-auto max-w-5xl space-y-9 px-5 py-11 sm:px-8 sm:py-16"
        >
          {merchant ? (
            <MerchantReport methods={providers()} googleFailed={(await searchParams).auth === "failed"}>
              <DemoReports localImport={false} />
            </MerchantReport>
          ) : <DemoReports localImport={localImport} />}
        </main>
      </div>
    </MotionProvider>
  );
}

function DemoReports({ localImport }: { localImport: boolean }) {
  return (
    <>
      <div className="max-w-2xl space-y-4">
        <h1 className="text-4xl leading-[1.1] font-extrabold tracking-[-.04em] text-ink sm:text-5xl">
          Pilih laporan contoh
        </h1>
        <p className="max-w-lg text-base leading-relaxed text-muted">
          Pilih laporan untuk melihat rincian biaya dan meninjau bukti per pesanan.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {examples.map(({ title, description, detail, preset, Icon }) => (
          <section key={preset} className="flex flex-col items-start rounded-3xl border-[1.5px] border-ink bg-white p-6 shadow-[4px_4px_0_var(--color-ink)] sm:p-8">
            <div className="mb-7 flex w-full items-center justify-between gap-3">
              <Icon className="size-9" strokeWidth={1.8} aria-hidden />
              <span className="text-sm font-bold">{detail}</span>
            </div>
            <h2 className="text-2xl font-extrabold tracking-[-.04em]">{title}</h2>
            <p className="mt-3 mb-7 grow text-sm leading-relaxed text-muted sm:text-base">{description}</p>
            <DemoLaunchButton
              preset={preset}
              label={preset === "standard" ? "Cek laporan standar" : "Cek variasi kolom"}
              className="w-full border border-ink px-5 py-3.5 text-sm sm:w-auto"
              variant={preset === "standard" ? "lime" : "dark"}
            />
          </section>
        ))}
      </div>

      {localImport ? (
        <section className="space-y-5 border-t border-border-soft pt-8">
          <h2 className="text-2xl font-extrabold tracking-tight">Pengujian lokal</h2>
          <UploadWorkspaceForm />
        </section>
      ) : (
        <p className="flex items-start gap-2 text-sm leading-relaxed text-muted">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          Demo publik hanya menggunakan laporan contoh. Kamu tidak perlu mengunggah data pribadi atau laporan toko asli.
        </p>
      )}
    </>
  );
}
