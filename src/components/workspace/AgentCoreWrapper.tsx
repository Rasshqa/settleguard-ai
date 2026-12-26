"use client";

import {
  Component,
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import { AnimatePresence, m } from "framer-motion";
import { Layers, Pause, Play } from "lucide-react";
import { EASE_OUT_EXPO } from "@/components/landing/LandingMotionProvider";
import { AgentCore2D } from "@/components/workspace/AgentCore2D";
import {
  AGENT_CORE_META,
  type AgentCoreState,
} from "@/components/workspace/agent-core-types";

const STORAGE_KEY = "settleguard_2d_lite";

const DynamicAgentCore3D = dynamic(
  () => import("./AgentCore3D").then((mod) => mod.AgentCore3D),
  {
    ssr: false,
    loading: () => <AgentCore2D state="idle" />,
  }
);

interface ErrorBoundaryProps {
  fallback: ReactNode;
  onError?: () => void;
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class CanvasErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch() {
    this.props.onError?.();
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function detectCanvas3DSupport(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2", { powerPreference: "low-power" }) ||
      canvas.getContext("webgl", { powerPreference: "low-power" });
    return Boolean(gl);
  } catch {
    return false;
  }
}

export interface AgentCoreWrapperProps {
  state: AgentCoreState;
  activeGateLabel?: string | null;
}

export function AgentCoreWrapper({
  state,
  activeGateLabel,
}: AgentCoreWrapperProps) {
  const [mounted, setMounted] = useState(false);
  const [manual2DLite, setManual2DLite] = useState(false);
  const [paused, setPaused] = useState(false);
  const [pulseTrigger, setPulseTrigger] = useState(0);
  const [supported3D, setSupported3D] = useState(true);
  const [runtimeFallback, setRuntimeFallback] = useState(false);

  useEffect(() => {
    setMounted(true);
    setSupported3D(detectCanvas3DSupport());
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "1" || saved === "true") {
        setManual2DLite(true);
      }
    } catch {
      // Storage may be restricted in private webviews.
    }
  }, []);

  const toggle2DLite = useCallback(() => {
    setManual2DLite((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage write errors.
      }
      return next;
    });
  }, []);

  const handleFallback = useCallback(() => {
    setRuntimeFallback(true);
  }, []);

  const meta = AGENT_CORE_META[state];
  const use2D = !mounted || manual2DLite || !supported3D || runtimeFallback;
  const badgeText =
    state === "hitl_pause" && activeGateLabel
      ? `MENUNGGU ANDA · ${activeGateLabel}`
      : meta.badgeLabel;

  return (
    <section
      aria-label="Status pengecekan"
      className="relative shrink-0 overflow-hidden rounded-3xl bg-charcoal p-4 text-white"
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold tracking-wide uppercase ${meta.badgeClass}`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`}
              aria-hidden="true"
            />
            {badgeText}
          </span>
          <p className="text-[11px] leading-snug text-zinc-300">
            {meta.subtitle}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPaused((prev) => !prev)}
            aria-pressed={paused}
            aria-label={paused ? "Putar animasi" : "Jeda animasi"}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-white/15 bg-white/5 text-zinc-200 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime"
          >
            {paused ? (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={toggle2DLite}
            aria-pressed={manual2DLite}
            aria-label={manual2DLite ? "Gunakan tampilan 3D" : "Gunakan tampilan ringan 2D"}
            className={`inline-flex min-h-[44px] items-center gap-1 rounded-full border px-3 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime ${
              manual2DLite
                ? "border-lime-hover bg-lime text-ink"
                : "border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10"
            }`}
          >
            <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{manual2DLite ? "2D" : "3D"}</span>
          </button>
        </div>
      </div>

      <div
        className={`relative flex h-36 w-full items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-charcoal-deep ${!paused && !use2D ? "cursor-pointer" : ""}`}
        aria-hidden="true"
        onClick={() => {
          if (!paused && !use2D) {
            setPulseTrigger((prev) => prev + 1);
          }
        }}
      >
        <AnimatePresence mode="wait" initial={false}>
          {use2D ? (
            <m.div
              key="core-2d"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
              className="flex h-full w-full items-center justify-center"
            >
              <AgentCore2D state={state} paused={paused} />
            </m.div>
          ) : (
            <m.div
              key="core-3d"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
              className="flex h-full w-full items-center justify-center"
            >
              <CanvasErrorBoundary
                fallback={<AgentCore2D state={state} />}
                onError={handleFallback}
              >
                <DynamicAgentCore3D
                  state={state}
                  paused={paused}
                  pulseTrigger={pulseTrigger}
                  onContextLost={handleFallback}
                />
              </CanvasErrorBoundary>
            </m.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
