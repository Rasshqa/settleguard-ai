import type { BatchStatus } from "@/lib/domain/types";

export type AgentCoreState = "idle" | "auditing" | "hitl_pause" | "completed";

export type ConsoleConnectionState =
  | "idle"
  | "streaming"
  | "restored"
  | "paused"
  | "completed"
  | "error";

export interface AgentCoreVisualMeta {
  hex: string;
  wireHex: string;
  badgeLabel: string;
  subtitle: string;
  badgeClass: string;
  dotClass: string;
  rotationSpeed: number;
  pulseSpeed: number;
  pulseAmp: number;
  emissiveIntensity: number;
}

export const AGENT_CORE_META: Record<AgentCoreState, AgentCoreVisualMeta> = {
  idle: {
    hex: "#A1A1AA",
    wireHex: "#71717A",
    badgeLabel: "SIAP",
    subtitle: "Menunggu data pengecekan",
    badgeClass: "bg-white/10 text-zinc-200 border-white/15",
    dotClass: "bg-zinc-400",
    rotationSpeed: 0.18,
    pulseSpeed: 1.0,
    pulseAmp: 0.02,
    emissiveIntensity: 0.25,
  },
  auditing: {
    hex: "#E2FA84",
    wireHex: "#D4EE6A",
    badgeLabel: "MENGHITUNG",
    subtitle: "Memeriksa potongan, ongkir, dan pajak",
    badgeClass: "bg-lime/15 text-lime border-lime/40",
    dotClass: "bg-lime motion-safe:animate-pulse",
    rotationSpeed: 0.95,
    pulseSpeed: 3.4,
    pulseAmp: 0.06,
    emissiveIntensity: 0.72,
  },
  hitl_pause: {
    hex: "#F7F5EE",
    wireHex: "#E2FA84",
    badgeLabel: "MENUNGGU ANDA",
    subtitle: "Ada langkah yang perlu persetujuan Anda",
    badgeClass: "bg-white/15 text-cream border-lime/40",
    dotClass: "bg-lime",
    rotationSpeed: 0.34,
    pulseSpeed: 2.0,
    pulseAmp: 0.04,
    emissiveIntensity: 0.45,
  },
  completed: {
    hex: "#E2FA84",
    wireHex: "#F7F5EE",
    badgeLabel: "SELESAI",
    subtitle: "Semua langkah selesai dan riwayat terverifikasi",
    badgeClass: "bg-lime text-ink border-lime-hover",
    dotClass: "bg-ink",
    rotationSpeed: 0.24,
    pulseSpeed: 1.2,
    pulseAmp: 0.025,
    emissiveIntensity: 0.48,
  },
};

export const AGENT_CORE_GEOMETRY = {
  innerIcosahedronRadius: 1.02,
  innerIcosahedronDetail: 1, // 20 * 4^1 = 80 triangles
  outerWireRadius: 1.44,
  outerWireDetail: 0, // 20 triangles
  primaryRingRadius: 1.78,
  primaryRingTube: 0.024,
  primaryRingRadialSegments: 8,
  primaryRingTubularSegments: 48, // 8 * 48 * 2 = 768 triangles
  secondaryRingRadius: 1.62,
  secondaryRingTube: 0.014,
  secondaryRingRadialSegments: 6,
  secondaryRingTubularSegments: 36, // 6 * 36 * 2 = 432 triangles
  scannerRingRadius: 1.52,
  scannerRingTube: 0.016,
  scannerRingRadialSegments: 6,
  scannerRingTubularSegments: 28, // 6 * 28 * 2 = 336 triangles
  satelliteCount: 3,
  satelliteRadius: 0.095, // octahedron detail 0 = 8 tris each -> 24 triangles
} as const;

export function getAgentCoreTotalTriangles(): number {
  const innerTris = 20 * 4 ** AGENT_CORE_GEOMETRY.innerIcosahedronDetail;
  const outerTris = 20 * 4 ** AGENT_CORE_GEOMETRY.outerWireDetail;
  const ring1Tris =
    AGENT_CORE_GEOMETRY.primaryRingRadialSegments *
    AGENT_CORE_GEOMETRY.primaryRingTubularSegments *
    2;
  const ring2Tris =
    AGENT_CORE_GEOMETRY.secondaryRingRadialSegments *
    AGENT_CORE_GEOMETRY.secondaryRingTubularSegments *
    2;
  const scannerTris =
    AGENT_CORE_GEOMETRY.scannerRingRadialSegments *
    AGENT_CORE_GEOMETRY.scannerRingTubularSegments *
    2;
  const satelliteTris = AGENT_CORE_GEOMETRY.satelliteCount * 8;
  return (
    innerTris +
    outerTris +
    ring1Tris +
    ring2Tris +
    scannerTris +
    satelliteTris
  );
}

export function mapBatchStatusToAgentCoreState(
  status: BatchStatus
): AgentCoreState {
  switch (status) {
    case "PROCESSING":
      return "auditing";
    case "WAITING_HITL":
      return "hitl_pause";
    case "COMPLETED":
      return "completed";
    default:
      return "idle";
  }
}

export function mapConsoleConnectionToAgentCoreState(
  connection: ConsoleConnectionState,
  initialStatus: BatchStatus
): AgentCoreState {
  switch (connection) {
    case "streaming":
      return "auditing";
    case "paused":
      return "hitl_pause";
    case "completed":
      return "completed";
    case "restored":
      return mapBatchStatusToAgentCoreState(initialStatus);
    case "error":
    case "idle":
    default:
      return "idle";
  }
}
