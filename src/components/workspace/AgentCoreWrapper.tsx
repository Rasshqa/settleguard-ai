"use client";

import {
  Component,
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import { Cpu, Layers } from "lucide-react";
import { AgentCore2D } from "@/components/workspace/AgentCore2D";
import {
  AGENT_CORE_META,
  getAgentCoreTotalTriangles,
  type AgentCoreState,
} from "@/components/workspace/agent-core-types";

const STORAGE_KEY = "settleguard_2d_lite";
const TOTAL_TRIANGLES = getAgentCoreTotalTriangles();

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

class WebGLErrorBoundary extends Component<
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

function detectWebGLSupport(): boolean {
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
  const [webglSupported, setWebglSupported] = useState(true);
  const [runtimeFallback, setRuntimeFallback] = useState(false);

  useEffect(() => {
    setMounted(true);
    setWebglSupported(detectWebGLSupport());
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "1" || saved === "true") {
        setManual2DLite(true);
      }
    } catch {
      // Ignore storage access restrictions (e.g. private webviews)
    }
  }, []);

  const toggle2DLite = useCallback(() => {
    setManual2DLite((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  }, []);

  const handleWebGLFailure = useCallback(() => {
    setRuntimeFallback(true);
  }, []);

  const meta = AGENT_CORE_META[state];
  const use2D = !mounted || manual2DLite || !webglSupported || runtimeFallback;
  const rendererLabel = use2D ? "2D Lite" : "3D WebGL";
  const badgeText =
    state === "hitl_pause" && activeGateLabel
      ? `HITL PAUSE · ${activeGateLabel}`
      : meta.badgeLabel;

  return (
    <section
      aria-label="SettleGuard Agent Core Status"
      className="relative rounded-3xl bg-charcoal border border-white/10 overflow-hidden p-4"
    >
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide ${meta.badgeClass}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
              {badgeText}
            </span>
          </div>
          <p className="text-[11px] text-zinc-400 leading-snug">
            {meta.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={toggle2DLite}
          aria-pressed={manual2DLite}
          title={
            manual2DLite
              ? "Aktifkan kembali core 3D WebGL"
              : "Beralih ke mode ringan 2D Lite"
          }
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition shrink-0 cursor-pointer min-h-[36px] ${
            manual2DLite
              ? "bg-lime text-ink border-lime-hover"
              : "bg-white/5 text-zinc-200 border-white/15 hover:bg-white/10"
          }`}
        >
          <Layers className="w-3.5 h-3.5 shrink-0" />
          <span>2D Lite</span>
        </button>
      </div>

      {/* Core Canvas Viewport */}
      <div className="relative h-44 sm:h-48 w-full flex items-center justify-center rounded-2xl bg-charcoal-deep/90 border border-white/5 overflow-hidden">
        {use2D ? (
          <AgentCore2D state={state} />
        ) : (
          <WebGLErrorBoundary
            fallback={<AgentCore2D state={state} />}
            onError={handleWebGLFailure}
          >
            <DynamicAgentCore3D
              state={state}
              onContextLost={handleWebGLFailure}
            />
          </WebGLErrorBoundary>
        )}

        <div className="pointer-events-none absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 text-[10px] font-mono text-zinc-400">
          <span className="inline-flex items-center gap-1 rounded-full bg-black/45 border border-white/10 px-2 py-0.5 text-zinc-200">
            <Cpu className="w-3 h-3 text-lime" />
            {rendererLabel}
            {!webglSupported && mounted ? " (Auto Fallback)" : ""}
            {runtimeFallback ? " (Recovered)" : ""}
          </span>
          <span className="rounded-full bg-black/45 border border-white/10 px-2 py-0.5 tabular-nums">
            {use2D ? "SVG Shield" : `${TOTAL_TRIANGLES} tris`}
          </span>
        </div>
      </div>
    </section>
  );
}
