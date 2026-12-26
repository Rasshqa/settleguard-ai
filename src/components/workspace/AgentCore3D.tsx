"use client";

import { useEffect, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import type { Group, Mesh, MeshBasicMaterial, MeshStandardMaterial } from "three";
import {
  AGENT_CORE_GEOMETRY,
  AGENT_CORE_META,
  type AgentCoreState,
} from "@/components/workspace/agent-core-types";

export interface AgentCore3DProps {
  state: AgentCoreState;
  paused?: boolean;
  pulseTrigger?: number;
  onContextLost?: () => void;
}

const SATELLITE_PHASES = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3] as const;

function CoreMeshes({
  state,
  paused = false,
  pulseTrigger = 0,
}: {
  state: AgentCoreState;
  paused?: boolean;
  pulseTrigger?: number;
}) {
  const rootRef = useRef<Group>(null);
  const innerRef = useRef<Mesh>(null);
  const outerRef = useRef<Mesh>(null);
  const ring1Ref = useRef<Mesh>(null);
  const ring2Ref = useRef<Mesh>(null);
  const scannerRef = useRef<Mesh>(null);
  const scannerMatRef = useRef<MeshBasicMaterial>(null);
  const satelliteRefs = useRef<Array<Mesh | null>>([]);
  const innerMatRef = useRef<MeshStandardMaterial>(null);
  const reduceMotionRef = useRef(false);
  const animTimeRef = useRef(0);
  const smoothSpeedRef = useRef(AGENT_CORE_META[state].rotationSpeed);
  const smoothEmissiveRef = useRef(AGENT_CORE_META[state].emissiveIntensity);
  const impulseRef = useRef(0);
  const prevStateRef = useRef(state);
  const prevTriggerRef = useRef(pulseTrigger);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    reduceMotionRef.current = mq.matches;
    const handleChange = (e: MediaQueryListEvent) => {
      reduceMotionRef.current = e.matches;
    };
    mq.addEventListener?.("change", handleChange);
    return () => {
      mq.removeEventListener?.("change", handleChange);
    };
  }, []);

  useEffect(() => {
    if (prevStateRef.current !== state) {
      prevStateRef.current = state;
      impulseRef.current = 1;
    }
  }, [state]);

  useEffect(() => {
    if (prevTriggerRef.current !== pulseTrigger) {
      prevTriggerRef.current = pulseTrigger;
      impulseRef.current = 1;
    }
  }, [pulseTrigger]);

  useFrame((clockState, delta) => {
    const meta = AGENT_CORE_META[state];
    const dt = Math.min(delta, 0.05);
    const frozen = reduceMotionRef.current || paused;

    if (frozen) {
      if (rootRef.current) {
        rootRef.current.position.y = 0;
      }
      if (innerRef.current) {
        innerRef.current.scale.setScalar(1);
      }
      if (innerMatRef.current) {
        innerMatRef.current.emissiveIntensity = meta.emissiveIntensity * 0.85;
      }
      if (scannerRef.current && scannerMatRef.current) {
        scannerRef.current.position.y = 0;
        scannerRef.current.scale.setScalar(1);
        scannerMatRef.current.opacity = 0.25;
      }
      return;
    }

    animTimeRef.current += dt;
    const t = animTimeRef.current;
    if (impulseRef.current > 0.001) {
      impulseRef.current *= Math.exp(-dt * 3.0);
    } else {
      impulseRef.current = 0;
    }
    const impulse = impulseRef.current;

    smoothSpeedRef.current +=
      (meta.rotationSpeed - smoothSpeedRef.current) * Math.min(1, dt * 4);
    smoothEmissiveRef.current +=
      (meta.emissiveIntensity - smoothEmissiveRef.current) * Math.min(1, dt * 4);

    const speed = smoothSpeedRef.current + impulse * 1.4;

    if (rootRef.current) {
      const targetX = clockState.pointer.y * 0.28;
      const targetY = clockState.pointer.x * 0.38;
      rootRef.current.rotation.x += (targetX - rootRef.current.rotation.x) * Math.min(1, dt * 5);
      rootRef.current.rotation.y += (targetY - rootRef.current.rotation.y) * Math.min(1, dt * 5);
      rootRef.current.position.y = Math.sin(t * 1.35) * 0.08;
    }

    if (innerRef.current) {
      innerRef.current.rotation.y += dt * speed;
      innerRef.current.rotation.x += dt * speed * 0.45;
      const pulse =
        1 +
        Math.sin(t * meta.pulseSpeed) * meta.pulseAmp +
        impulse * 0.14;
      innerRef.current.scale.setScalar(pulse);
    }

    if (outerRef.current) {
      outerRef.current.rotation.y -= dt * speed * 0.55;
      outerRef.current.rotation.z += dt * speed * 0.25;
      outerRef.current.scale.setScalar(1 + impulse * 0.12);
    }

    if (ring1Ref.current) {
      ring1Ref.current.rotation.z += dt * speed * 0.72;
    }

    if (ring2Ref.current) {
      ring2Ref.current.rotation.x += dt * speed * 0.52;
      ring2Ref.current.rotation.y -= dt * speed * 0.42;
    }

    if (scannerRef.current && scannerMatRef.current) {
      if (state === "auditing") {
        scannerRef.current.position.y = Math.sin(t * 2.8) * 1.05;
        scannerRef.current.scale.setScalar(1 + impulse * 0.15);
        scannerMatRef.current.opacity = 0.72;
      } else if (state === "hitl_pause") {
        const phase = (t * 0.58) % 1;
        scannerRef.current.position.y = 0;
        scannerRef.current.scale.setScalar(0.9 + phase * 0.9);
        scannerMatRef.current.opacity = (1 - phase) * 0.65;
      } else if (state === "completed") {
        scannerRef.current.position.y = 0;
        scannerRef.current.scale.setScalar(1.06 + Math.sin(t * 1.4) * 0.04 + impulse * 0.1);
        scannerMatRef.current.opacity = 0.55;
      } else {
        scannerRef.current.position.y = Math.sin(t * 0.8) * 0.25;
        scannerRef.current.scale.setScalar(1);
        scannerMatRef.current.opacity = 0.22;
      }
    }

    SATELLITE_PHASES.forEach((phase, idx) => {
      const sat = satelliteRefs.current[idx];
      if (!sat) return;
      const orbitSpeed =
        state === "auditing" ? 2.1 : state === "hitl_pause" ? 0.6 : state === "completed" ? 0.85 : 0.35;
      const orbitRadius =
        state === "completed" ? 1.88 : 1.72 + Math.sin(t * 1.4 + phase) * 0.12 + impulse * 0.2;
      const angle = t * orbitSpeed + phase;
      const tilt = state === "completed" ? 0.12 : 0.5;
      sat.position.set(
        Math.cos(angle) * orbitRadius,
        Math.sin(angle * (state === "auditing" ? 2 : 1)) * tilt,
        Math.sin(angle) * orbitRadius
      );
      sat.rotation.y += dt * 1.8;
      sat.rotation.x += dt * 1.2;
    });

    if (innerMatRef.current) {
      innerMatRef.current.emissiveIntensity =
        smoothEmissiveRef.current +
        Math.sin(t * meta.pulseSpeed) * 0.08 +
        impulse * 0.35;
    }
  });

  const meta = AGENT_CORE_META[state];

  return (
    <group ref={rootRef}>
      {/* Inner faceted core (80 triangles) */}
      <mesh ref={innerRef}>
        <icosahedronGeometry
          args={[
            AGENT_CORE_GEOMETRY.innerIcosahedronRadius,
            AGENT_CORE_GEOMETRY.innerIcosahedronDetail,
          ]}
        />
        <meshStandardMaterial
          ref={innerMatRef}
          color="#2A2A2A"
          emissive={meta.hex}
          emissiveIntensity={meta.emissiveIntensity}
          metalness={0.35}
          roughness={0.38}
          flatShading
        />
      </mesh>

      {/* Outer wireframe shield cage (20 triangles) */}
      <mesh ref={outerRef}>
        <icosahedronGeometry
          args={[
            AGENT_CORE_GEOMETRY.outerWireRadius,
            AGENT_CORE_GEOMETRY.outerWireDetail,
          ]}
        />
        <meshBasicMaterial
          color={meta.wireHex}
          wireframe
          transparent
          opacity={state === "idle" ? 0.38 : 0.68}
        />
      </mesh>

      {/* Primary tilted orbital ring (768 triangles) */}
      <mesh ref={ring1Ref} rotation={[Math.PI * 0.36, Math.PI * 0.14, 0]}>
        <torusGeometry
          args={[
            AGENT_CORE_GEOMETRY.primaryRingRadius,
            AGENT_CORE_GEOMETRY.primaryRingTube,
            AGENT_CORE_GEOMETRY.primaryRingRadialSegments,
            AGENT_CORE_GEOMETRY.primaryRingTubularSegments,
          ]}
        />
        <meshBasicMaterial
          color={meta.hex}
          transparent
          opacity={state === "idle" ? 0.42 : 0.85}
        />
      </mesh>

      {/* Secondary orthogonal orbital ring (432 triangles) */}
      <mesh ref={ring2Ref} rotation={[-Math.PI * 0.25, Math.PI * 0.3, 0]}>
        <torusGeometry
          args={[
            AGENT_CORE_GEOMETRY.secondaryRingRadius,
            AGENT_CORE_GEOMETRY.secondaryRingTube,
            AGENT_CORE_GEOMETRY.secondaryRingRadialSegments,
            AGENT_CORE_GEOMETRY.secondaryRingTubularSegments,
          ]}
        />
        <meshBasicMaterial
          color={meta.wireHex}
          transparent
          opacity={state === "idle" ? 0.24 : 0.5}
        />
      </mesh>

      {/* State-driven scanner / beacon ripple ring (336 triangles) */}
      <mesh ref={scannerRef} rotation={[Math.PI * 0.5, 0, 0]}>
        <torusGeometry
          args={[
            AGENT_CORE_GEOMETRY.scannerRingRadius,
            AGENT_CORE_GEOMETRY.scannerRingTube,
            AGENT_CORE_GEOMETRY.scannerRingRadialSegments,
            AGENT_CORE_GEOMETRY.scannerRingTubularSegments,
          ]}
        />
        <meshBasicMaterial
          ref={scannerMatRef}
          color={meta.hex}
          transparent
          opacity={0.45}
        />
      </mesh>

      {/* 3 orbiting octahedral data satellites (24 triangles total) */}
      {SATELLITE_PHASES.map((phase, idx) => (
        <mesh
          key={`core-sat-${idx}`}
          position={[
            Math.cos(phase) * 1.72,
            Math.sin(phase) * 0.5,
            Math.sin(phase) * 1.72,
          ]}
          ref={(el) => {
            satelliteRefs.current[idx] = el;
          }}
        >
          <octahedronGeometry args={[AGENT_CORE_GEOMETRY.satelliteRadius, 0]} />
          <meshStandardMaterial
            color={idx === 0 ? meta.hex : meta.wireHex}
            emissive={meta.hex}
            emissiveIntensity={state === "idle" ? 0.15 : 0.45}
            flatShading
          />
        </mesh>
      ))}
    </group>
  );
}

export function AgentCore3D({
  state,
  paused = false,
  pulseTrigger = 0,
  onContextLost,
}: AgentCore3DProps) {
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  return (
    <Canvas
      dpr={[1, 1.5]}
      camera={{ position: [0, 0, 5.1], fov: 42 }}
      shadows={false}
      gl={{
        antialias: true,
        alpha: true,
        powerPreference: "low-power",
        depth: true,
      }}
      onCreated={({ gl }) => {
        const canvas = gl.domElement;
        const handleLost = (event: Event) => {
          event.preventDefault();
          onContextLost?.();
        };
        canvas.addEventListener("webglcontextlost", handleLost, false);
        cleanupRef.current = () => {
          canvas.removeEventListener("webglcontextlost", handleLost, false);
        };
      }}
      className="w-full h-full"
    >
      <ambientLight intensity={0.75} />
      <directionalLight position={[4, 5, 4]} intensity={1.25} color="#FFFDF5" />
      <pointLight
        position={[-4, -2, 3]}
        intensity={0.9}
        color={AGENT_CORE_META[state].hex}
      />
      <CoreMeshes state={state} paused={paused} pulseTrigger={pulseTrigger} />
    </Canvas>
  );
}
