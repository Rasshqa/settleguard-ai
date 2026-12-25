import { HeroSection } from "@/components/landing/HeroSection";
import { HitlFlowSection } from "@/components/landing/HitlFlowSection";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingMotionProvider } from "@/components/landing/LandingMotionProvider";
import { LandingNav } from "@/components/landing/LandingNav";
import { MoatsBentoSection } from "@/components/landing/MoatsBentoSection";

export default function HomePage() {
  return (
    <LandingMotionProvider>
      <div className="min-h-screen overflow-x-clip bg-cream text-ink">
        <LandingNav />
        <main>
          <HeroSection />
          <HitlFlowSection />
          <MoatsBentoSection />
        </main>
        <LandingFooter />
      </div>
    </LandingMotionProvider>
  );
}
