"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { Pause, Play, Radar } from "lucide-react";

const HeroSceneCanvas = dynamic(() => import("./HeroSceneCanvas"), {
  ssr: false,
  loading: () => <HeroSceneFallback />,
});

function HeroSceneFallback() {
  return (
    <div
      aria-hidden="true"
      className="relative flex h-full w-full items-center justify-center"
    >
      <div className="relative mb-8 size-44 sm:size-56">
        <div className="absolute inset-0 rotate-12 rounded-3xl border border-charcoal/25 bg-charcoal/95 shadow-sm" />
        <div className="absolute inset-4 -rotate-6 rounded-3xl border border-border-soft bg-cream-soft" />
        <div className="absolute inset-10 rotate-45 rounded-2xl border border-charcoal/15 bg-lime shadow-sm" />
      </div>
    </div>
  );
}

export interface HeroScene3DProps {
  scrollProgress: number;
}

export function HeroScene3D({ scrollProgress }: HeroScene3DProps) {
  const [contextLost, setContextLost] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [paused, setPaused] = useState(false);
  const [scanTrigger, setScanTrigger] = useState(0);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = ({ matches }: MediaQueryList | MediaQueryListEvent) => {
      setReduceMotion(matches);
      if (!matches) {
        const gl = document.createElement("canvas").getContext("webgl2");
        if (!gl) {
          setContextLost(true);
          return;
        }
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
      setMounted(true);
    };
    onChange(mq);
    mq.addEventListener?.("change", onChange);
    return () => {
      mq.removeEventListener?.("change", onChange);
    };
  }, []);

  const showStaticFallback = !mounted || contextLost || reduceMotion;
  const effectivePaused = paused || reduceMotion;

  return (
    <div className="relative h-[300px] w-full max-w-full min-w-0 overflow-hidden sm:h-[380px] lg:h-[440px]">
      <div
        className={`h-full w-full min-w-0 overflow-hidden ${effectivePaused ? "" : "cursor-pointer"}`}
        aria-hidden="true"
        onClick={() => {
          if (!effectivePaused) {
            setScanTrigger((prev) => prev + 1);
          }
        }}
      >
        {showStaticFallback ? (
          <HeroSceneFallback />
        ) : (
          <HeroSceneCanvas
            scrollProgress={scrollProgress}
            paused={effectivePaused}
            scanTrigger={scanTrigger}
            onContextLost={() => setContextLost(true)}
          />
        )}
      </div>

      {contextLost || reduceMotion ? (
        <p className="absolute inset-x-3 bottom-5 text-center text-sm text-muted">
          {reduceMotion ? "Animasi dinonaktifkan sesuai pengaturan perangkat." : "Tampilan statis karena 3D tidak tersedia di perangkat ini."}
        </p>
      ) : mounted && (
        <div className="absolute right-2 bottom-2 z-20 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setScanTrigger((prev) => prev + 1)}
            disabled={effectivePaused}
            aria-label="Picu efek pindai pada objek 3D"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-charcoal/30 bg-cream/95 px-3.5 text-xs font-semibold text-charcoal transition-colors hover:bg-cream-soft disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
          >
            <Radar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Pindai</span>
          </button>
          <button
            type="button"
            onClick={() => setPaused((prev) => !prev)}
            aria-pressed={effectivePaused}
            disabled={reduceMotion}
            aria-label={effectivePaused ? "Putar animasi objek 3D" : "Jeda animasi objek 3D"}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-charcoal/30 bg-cream/95 px-3.5 text-xs font-semibold text-charcoal transition-colors hover:bg-cream-soft disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-charcoal"
          >
            {effectivePaused ? (
              <>
                <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{reduceMotion ? "Animasi Dijeda" : "Putar"}</span>
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Jeda</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
