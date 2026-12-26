"use client";

import { useEffect, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import type { Group, Mesh, MeshStandardMaterial } from "three";
import {
  AGENT_CORE_GEOMETRY,
  AGENT_CORE_META,
  type AgentCoreState,
} from "@/components/workspace/agent-core-types";

export interface AgentCore3DProps {
  state: AgentCoreState;
  paused?: boolean;
  onContextLost?: () => void;
}

function CoreMeshes({
  state,
  paused = false,
}: {
  state: AgentCoreState;
  paused?: boolean;
}) {
  const rootRef = useRef<Group>(null);
  const innerRef = useRef<Mesh>(null);
  const outerRef = useRef<Mesh>(null);
  const ring1Ref = useRef<Mesh>(null);
  const ring2Ref = useRef<Mesh>(null);
  const innerMatRef = useRef<MeshStandardMaterial>(null);
  const reduceMotionRef = useRef(false);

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

  useFrame((clockState, delta) => {
    const meta = AGENT_CORE_META[state];
    const dt = Math.min(delta, 0.05);
    const frozen = reduceMotionRef.current || paused;

    if (frozen) {
      if (innerRef.current) {
        innerRef.current.scale.setScalar(1);
      }
      if (innerMatRef.current) {
        innerMatRef.current.emissiveIntensity = meta.emissiveIntensity * 0.85;
      }
      return;
    }

    if (rootRef.current) {
      const targetX = clockState.pointer.y * 0.25;
      const targetY = clockState.pointer.x * 0.35;
      rootRef.current.rotation.x += (targetX - rootRef.current.rotation.x) * Math.min(1, dt * 5);
      rootRef.current.rotation.y += (targetY - rootRef.current.rotation.y) * Math.min(1, dt * 5);
    }

    if (innerRef.current) {
      innerRef.current.rotation.y += dt * meta.rotationSpeed;
      innerRef.current.rotation.x += dt * meta.rotationSpeed * 0.45;
      const pulse =
        1 +
        Math.sin(clockState.clock.elapsedTime * meta.pulseSpeed) *
          meta.pulseAmp;
      innerRef.current.scale.setScalar(pulse);
    }

    if (outerRef.current) {
      outerRef.current.rotation.y -= dt * meta.rotationSpeed * 0.55;
      outerRef.current.rotation.z += dt * meta.rotationSpeed * 0.25;
    }

    if (ring1Ref.current) {
      ring1Ref.current.rotation.z += dt * meta.rotationSpeed * 0.7;
    }

    if (ring2Ref.current) {
      ring2Ref.current.rotation.x += dt * meta.rotationSpeed * 0.5;
      ring2Ref.current.rotation.y -= dt * meta.rotationSpeed * 0.4;
    }

    if (innerMatRef.current) {
      innerMatRef.current.emissiveIntensity =
        meta.emissiveIntensity +
        Math.sin(clockState.clock.elapsedTime * meta.pulseSpeed) * 0.08;
    }
  });

  const meta = AGENT_CORE_META[state];

  return (
    <group ref={rootRef}>
      {/* Inner ultra-low-poly faceted core (80 triangles) */}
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
    </group>
  );
}

export function AgentCore3D({
  state,
  paused = false,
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
      <CoreMeshes state={state} paused={paused} />
    </Canvas>
  );
}
