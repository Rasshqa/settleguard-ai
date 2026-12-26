"use client";

import {
  AGENT_CORE_META,
  type AgentCoreState,
} from "@/components/workspace/agent-core-types";

interface AgentCore2DProps {
  state: AgentCoreState;
  paused?: boolean;
}

export function AgentCore2D({ state, paused = false }: AgentCore2DProps) {
  const meta = AGENT_CORE_META[state];

  const outerSpinClass = paused
    ? ""
    : state === "auditing"
      ? "motion-safe:animate-[spin_7s_linear_infinite]"
      : state === "hitl_pause"
        ? "motion-safe:animate-[spin_18s_linear_infinite]"
        : "motion-safe:animate-[spin_28s_linear_infinite]";

  const innerSpinClass = paused
    ? ""
    : state === "auditing"
      ? "motion-safe:animate-[spin_5s_linear_infinite_reverse]"
      : state === "hitl_pause"
        ? "motion-safe:animate-[spin_14s_linear_infinite_reverse]"
        : "";

  const pulseClass =
    !paused && (state === "auditing" || state === "hitl_pause")
      ? "motion-safe:animate-pulse"
      : "";

  return (
    <div
      className="relative w-full h-full flex items-center justify-center select-none"
      aria-hidden="true"
    >
      {/* Subtle radial glow tuned to state */}
      <div
        className={`absolute w-32 h-32 rounded-full blur-2xl opacity-30 transition-colors duration-500 ${pulseClass}`}
        style={{ backgroundColor: meta.hex }}
      />

      <svg
        viewBox="0 0 180 180"
        className="relative w-40 h-40 overflow-visible"
        fill="none"
      >
        {/* Outer dashed orbit ring */}
        <g className={outerSpinClass} style={{ transformOrigin: "90px 90px" }}>
          <circle
            cx="90"
            cy="90"
            r="74"
            stroke={meta.wireHex}
            strokeWidth="1.5"
            strokeDasharray="10 8"
            opacity="0.5"
          />
          <circle cx="164" cy="90" r="3.5" fill={meta.hex} />
          <circle cx="16" cy="90" r="2.5" fill={meta.wireHex} opacity="0.8" />
        </g>

        {/* Inner tilted orbit */}
        <g className={innerSpinClass} style={{ transformOrigin: "90px 90px" }}>
          <ellipse
            cx="90"
            cy="90"
            rx="56"
            ry="24"
            stroke={meta.hex}
            strokeWidth="1.5"
            opacity="0.45"
            transform="rotate(-24 90 90)"
          />
        </g>

        {/* Low-poly geometric shield facet silhouette */}
        <polygon
          points="90,34 134,52 126,108 90,142 54,108 46,52"
          fill="#232323"
          stroke={meta.hex}
          strokeWidth="2.2"
          className="transition-all duration-500"
        />
        <polygon
          points="90,34 134,52 90,90"
          fill={meta.hex}
          opacity={state === "idle" ? "0.14" : "0.24"}
          className="transition-all duration-500"
        />
        <polygon
          points="90,34 46,52 90,90"
          fill={meta.wireHex}
          opacity="0.1"
        />
        <polygon
          points="90,90 126,108 90,142"
          fill={meta.hex}
          opacity="0.12"
        />
        <polygon
          points="90,90 54,108 90,142"
          fill={meta.wireHex}
          opacity="0.06"
        />
        <line
          x1="90"
          y1="34"
          x2="90"
          y2="142"
          stroke={meta.hex}
          strokeWidth="1"
          opacity="0.35"
        />
        <line
          x1="46"
          y1="52"
          x2="134"
          y2="52"
          stroke={meta.hex}
          strokeWidth="1"
          opacity="0.25"
        />
        <circle
          cx="90"
          cy="90"
          r="9"
          fill={meta.hex}
          opacity={state === "idle" ? "0.7" : "0.95"}
          className={`transition-all duration-500 ${pulseClass}`}
        />
      </svg>
    </div>
  );
}
