import { HeroSection } from "@/components/landing/HeroSection";
import { HorizontalLeakageSection } from "@/components/landing/HorizontalLeakageSection";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingMotionProvider } from "@/components/landing/LandingMotionProvider";
import { LandingNav } from "@/components/landing/LandingNav";
import { PinnedStepsSection } from "@/components/landing/PinnedStepsSection";
import { TrustProofSection } from "@/components/landing/TrustProofSection";

export default function HomePage() {
  return (
    <LandingMotionProvider>
      <div className="min-h-screen overflow-x-clip bg-cream text-ink">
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
        </main>
        <LandingFooter />
      </div>
    </LandingMotionProvider>
  );
}
