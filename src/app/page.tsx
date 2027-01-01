import { HeroSection } from "@/components/landing/HeroSection";
import { HorizontalLeakageSection } from "@/components/landing/HorizontalLeakageSection";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingMotionProvider } from "@/components/landing/LandingMotionProvider";
import { LandingNav } from "@/components/landing/LandingNav";
import { PinnedStepsSection } from "@/components/landing/PinnedStepsSection";
import { TrustProofSection } from "@/components/landing/TrustProofSection";

const questions = [
  ["Bagaimana cara mencoba tanpa laporan toko?", "Pilih “Coba data contoh” untuk memeriksa 25 pesanan simulasi. Di ruang kerja, kamu juga bisa memilih contoh laporan dengan susunan kolom yang berbeda."],
  ["Bisakah saya mengunggah laporan asli?", "Demo publik hanya menerima data contoh yang sudah disediakan. Simpan laporan toko dan identitas pembeli di perangkatmu."],
  ["Apakah semua selisih bisa diklaim?", "Hasil demo menunjukkan potensi selisih berdasarkan asumsi simulasi. Cocokkan tarif, periode, dan syarat toko sebelum mengajukan klaim."],
  ["Apakah dokumen langsung dikirim ke marketplace?", "Kamu bisa meninjau, mengedit, atau menolak draf. Persetujuan hanya menyiapkan dokumen untuk diunduh. Kamu sendiri yang mengirimkannya."],
];

export default function HomePage() {
  return (
    <LandingMotionProvider>
      <div className="landing min-h-screen overflow-x-clip bg-cream text-ink">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:inline-flex focus:min-h-[44px] focus:items-center focus:rounded-full focus:bg-charcoal focus:px-4 focus:text-sm focus:font-semibold focus:text-lime focus:outline-none focus:ring-2 focus:ring-lime"
        >
          Langsung ke konten utama
        </a>
        <LandingNav />
        <main id="main-content">
          <HeroSection />
          <PinnedStepsSection />
          <HorizontalLeakageSection />
          <TrustProofSection />
          <section id="faq" aria-labelledby="faq-heading" className="mx-auto grid max-w-[1248px] gap-7 px-5 py-16 sm:px-8 md:grid-cols-[2fr_3fr] md:py-24">
            <h2 id="faq-heading" className="text-4xl font-extrabold tracking-[-.05em] sm:text-5xl">
              Pertanyaan umum
            </h2>
            <div className="border-t border-ink">
              {questions.map(([question, answer]) => (
                <details key={question} className="group border-b border-border-soft">
                  <summary className="flex list-none items-center justify-between gap-3 py-6 font-bold sm:text-lg">
                    {question}
                    <span aria-hidden="true" className="text-2xl font-medium group-open:rotate-45">+</span>
                  </summary>
                  <p className="max-w-xl pb-6 leading-relaxed text-muted">{answer}</p>
                </details>
              ))}
            </div>
          </section>
        </main>
        <LandingFooter />
      </div>
    </LandingMotionProvider>
  );
}
