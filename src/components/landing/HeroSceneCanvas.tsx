"use client";

import { useEffect, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import type { Group, Mesh, MeshBasicMaterial, MeshStandardMaterial } from "three";

interface SceneRigProps {
  scrollProgress: number;
  paused: boolean;
  scanTrigger: number;
}

const SATELLITE_CONFIGS = [
  { radius: 2.08, speed: 0.62, tiltX: 0.35, tiltZ: 0.25, phase: 0, size: 0.095, color: "#E2FA84" },
  { radius: 1.88, speed: -0.78, tiltX: -0.45, tiltZ: 0.4, phase: 1.7, size: 0.075, color: "#232323" },
  { radius: 2.18, speed: 0.5, tiltX: 0.65, tiltZ: -0.3, phase: 3.2, size: 0.085, color: "#F7F5EE" },
  { radius: 1.75, speed: -0.58, tiltX: -0.25, tiltZ: -0.55, phase: 4.8, size: 0.07, color: "#232323" },
] as const;

type SatelliteConfig = (typeof SATELLITE_CONFIGS)[number];

function computeSatellitePosition(
  sat: SatelliteConfig,
  t: number,
  pulse: number
): [number, number, number] {
  const angle = t * sat.speed + sat.phase + pulse * 1.4;
  const r = sat.radius + pulse * 0.22;
  const x = Math.cos(angle) * r;
  const z = Math.sin(angle) * r * Math.cos(sat.tiltX);
  const y =
    Math.sin(angle) * r * Math.sin(sat.tiltX) +
    Math.cos(angle * 0.5) * sat.tiltZ * 0.45;
  return [x, y, z];
}

function SettlementPrismRig({ scrollProgress, paused, scanTrigger }: SceneRigProps) {
  const rootRef = useRef<Group>(null);
  const prismRef = useRef<Mesh>(null);
  const prismMatRef = useRef<MeshStandardMaterial>(null);
  const cageRef = useRef<Mesh>(null);
  const plateTopRef = useRef<Mesh>(null);
  const plateMidRef = useRef<Mesh>(null);
  const plateBotRef = useRef<Mesh>(null);
  const ring1Ref = useRef<Mesh>(null);
  const ring2Ref = useRef<Mesh>(null);
  const scannerRef = useRef<Mesh>(null);
  const scannerMatRef = useRef<MeshBasicMaterial>(null);
  const pulseRingRef = useRef<Mesh>(null);
  const pulseMatRef = useRef<MeshBasicMaterial>(null);
  const satelliteRefs = useRef<Array<Mesh | null>>([]);
  const smoothScrollRef = useRef(0);
  const animTimeRef = useRef(0);
  const pulseImpulseRef = useRef(0);
  const lastTriggerRef = useRef(scanTrigger);
  const hoveredScaleRef = useRef(1);

  useEffect(() => {
    if (scanTrigger !== lastTriggerRef.current) {
      lastTriggerRef.current = scanTrigger;
      if (!paused) {
        pulseImpulseRef.current = 1;
      }
    }
  }, [scanTrigger, paused]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    if (paused) return;

    smoothScrollRef.current +=
      (scrollProgress - smoothScrollRef.current) * Math.min(1, dt * 6);
    const s = smoothScrollRef.current;

    if (pulseImpulseRef.current > 0.001) {
      pulseImpulseRef.current *= Math.exp(-dt * 2.4);
    } else {
      pulseImpulseRef.current = 0;
    }
    const pulse = pulseImpulseRef.current;
    animTimeRef.current += dt;
    const t = animTimeRef.current;

    const pointerDist = Math.hypot(state.pointer.x, state.pointer.y);
    const targetScale = pointerDist < 0.85 ? 1.04 : 1.0;
    hoveredScaleRef.current += (targetScale - hoveredScaleRef.current) * Math.min(1, dt * 6);

    if (rootRef.current) {
      const targetRotX = state.pointer.y * 0.24 + s * 0.48;
      const targetRotY = state.pointer.x * 0.36 + s * 1.25;
      rootRef.current.rotation.x += (targetRotX - rootRef.current.rotation.x) * Math.min(1, dt * 5);
      rootRef.current.rotation.y += (targetRotY - rootRef.current.rotation.y) * Math.min(1, dt * 5);
      rootRef.current.scale.setScalar(hoveredScaleRef.current);
    }

    if (prismRef.current) {
      prismRef.current.rotation.y += dt * (0.45 + pulse * 3.2);
      prismRef.current.rotation.x += dt * (0.14 + pulse * 1.1);
      prismRef.current.position.y = Math.sin(t * 1.25) * 0.1;
      const prismScale = 1 + Math.sin(t * 2.0) * 0.03 + pulse * 0.14;
      prismRef.current.scale.setScalar(prismScale);
    }

    if (prismMatRef.current) {
      prismMatRef.current.emissiveIntensity =
        0.24 + Math.sin(t * 2.2) * 0.06 + pulse * 0.42;
    }

    if (cageRef.current) {
      cageRef.current.rotation.y -= dt * (0.28 + pulse * 1.8);
      cageRef.current.rotation.z += dt * 0.18;
      const cageScale = 1 + Math.cos(t * 1.6) * 0.04 + pulse * 0.2;
      cageRef.current.scale.setScalar(cageScale);
    }

    const fanOut = s * 0.24 + pulse * 0.32;

    if (plateTopRef.current) {
      plateTopRef.current.position.y = 1.06 + s * 0.56 + pulse * 0.2 + Math.sin(t * 1.1 + 0.5) * 0.07;
      plateTopRef.current.position.x = -0.35 - fanOut;
      plateTopRef.current.position.z = 0.55 + s * 0.2;
      plateTopRef.current.rotation.z = -0.14 + s * 0.14;
      plateTopRef.current.rotation.y = -0.35 + Math.sin(t * 0.5) * 0.08 + s * 0.22;
    }

    if (plateMidRef.current) {
      plateMidRef.current.position.y = -0.05 + Math.sin(t * 0.95 + 1.8) * 0.06;
      plateMidRef.current.position.x = 0.45 + fanOut;
      plateMidRef.current.position.z = -0.45 - s * 0.18;
      plateMidRef.current.rotation.z = 0.12 - s * 0.1;
      plateMidRef.current.rotation.y = 0.36 + Math.cos(t * 0.45) * 0.08 - s * 0.2;
    }

    if (plateBotRef.current) {
      plateBotRef.current.position.y = -1.12 - s * 0.42 - pulse * 0.18 + Math.sin(t * 1.05 + 3.0) * 0.06;
      plateBotRef.current.position.x = -0.22 - fanOut * 0.65;
      plateBotRef.current.position.z = 0.35 + s * 0.16;
      plateBotRef.current.rotation.z = 0.08 + s * 0.16;
      plateBotRef.current.rotation.y = 0.28 + Math.sin(t * 0.4 + 1.2) * 0.07 + s * 0.18;
    }

    if (ring1Ref.current) {
      ring1Ref.current.rotation.z += dt * (0.28 + pulse * 1.1);
      ring1Ref.current.rotation.x = Math.PI * 0.4 + s * 0.22 + Math.sin(t * 0.4) * 0.06;
    }

    if (ring2Ref.current) {
      ring2Ref.current.rotation.y -= dt * (0.22 + pulse * 0.9);
      ring2Ref.current.rotation.z += dt * 0.16;
      ring2Ref.current.rotation.x = -Math.PI * 0.28 - s * 0.18;
    }

    if (scannerRef.current && scannerMatRef.current) {
      const scanY = Math.sin(t * 1.55) * 1.22;
      scannerRef.current.position.y = scanY;
      const radialBreath = 1 + (1 - Math.abs(scanY) / 1.22) * 0.16 + pulse * 0.12;
      scannerRef.current.scale.set(radialBreath, radialBreath, 1);
      scannerMatRef.current.opacity = 0.32 + (1 - Math.abs(scanY) / 1.22) * 0.38 + pulse * 0.25;
    }

    if (pulseRingRef.current && pulseMatRef.current) {
      const progress = 1 - pulse;
      if (pulse > 0.01) {
        const waveScale = 0.95 + progress * 1.6;
        pulseRingRef.current.scale.setScalar(waveScale);
        pulseRingRef.current.visible = true;
        pulseMatRef.current.opacity = pulse * 0.72;
      } else {
        pulseRingRef.current.visible = false;
      }
    }

    SATELLITE_CONFIGS.forEach((sat, idx) => {
      const mesh = satelliteRefs.current[idx];
      if (!mesh) return;
      const [x, y, z] = computeSatellitePosition(sat, t, pulse);
      mesh.position.set(x, y, z);
      mesh.rotation.y += dt * 1.8;
      mesh.rotation.x += dt * 1.2;
    });
  });

  return (
    <group ref={rootRef}>
      {/* Central faceted prism */}
      <mesh ref={prismRef} castShadow={false}>
        <octahedronGeometry args={[1.04, 0]} />
        <meshStandardMaterial
          ref={prismMatRef}
          color="#E2FA84"
          emissive="#E2FA84"
          emissiveIntensity={0.24}
          roughness={0.28}
          metalness={0.18}
          flatShading
        />
      </mesh>

      {/* Counter-rotating wireframe lattice cage */}
      <mesh ref={cageRef}>
        <octahedronGeometry args={[1.34, 0]} />
        <meshBasicMaterial color="#232323" wireframe transparent opacity={0.34} />
      </mesh>

      {/* Primary gyroscopic ring */}
      <mesh ref={ring1Ref} rotation={[Math.PI * 0.4, Math.PI * 0.12, 0]}>
        <torusGeometry args={[1.95, 0.022, 8, 56]} />
        <meshBasicMaterial color="#232323" transparent opacity={0.44} />
      </mesh>

      {/* Secondary counter-rotating gyroscopic ring */}
      <mesh ref={ring2Ref} rotation={[-Math.PI * 0.28, Math.PI * 0.26, 0]}>
        <torusGeometry args={[1.65, 0.015, 6, 48]} />
        <meshBasicMaterial color="#595852" transparent opacity={0.36} />
      </mesh>

      {/* Continuous vertical audit scanner ring */}
      <mesh ref={scannerRef} rotation={[Math.PI * 0.5, 0, 0]}>
        <torusGeometry args={[1.62, 0.016, 6, 48]} />
        <meshBasicMaterial
          ref={scannerMatRef}
          color="#E2FA84"
          transparent
          opacity={0.48}
        />
      </mesh>

      {/* Interactive scan-pulse shockwave ring */}
      <mesh ref={pulseRingRef} visible={false} rotation={[Math.PI * 0.5, 0, 0]}>
        <torusGeometry args={[1.3, 0.028, 6, 48]} />
        <meshBasicMaterial
          ref={pulseMatRef}
          color="#E2FA84"
          transparent
          opacity={0}
        />
      </mesh>

      {/* Floating ledger plates */}
      <mesh ref={plateTopRef} position={[-0.35, 1.06, 0.55]} rotation={[0.24, -0.35, -0.14]}>
        <boxGeometry args={[1.52, 0.14, 0.94]} />
        <meshStandardMaterial color="#232323" roughness={0.48} metalness={0.32} />
      </mesh>

      <mesh ref={plateMidRef} position={[0.45, -0.05, -0.45]} rotation={[-0.22, 0.36, 0.12]}>
        <boxGeometry args={[1.66, 0.12, 1.02]} />
        <meshStandardMaterial color="#F7F5EE" roughness={0.62} metalness={0.05} />
      </mesh>

      <mesh ref={plateBotRef} position={[-0.22, -1.12, 0.35]} rotation={[0.18, 0.28, 0.08]}>
        <boxGeometry args={[1.38, 0.14, 0.86]} />
        <meshStandardMaterial color="#1A1A1A" roughness={0.42} metalness={0.38} />
      </mesh>

      {/* Orbiting data satellites */}
      {SATELLITE_CONFIGS.map((sat, idx) => (
        <mesh
          key={`sat-${idx}`}
          position={computeSatellitePosition(sat, 0, 0)}
          ref={(el) => {
            satelliteRefs.current[idx] = el;
          }}
        >
          <octahedronGeometry args={[sat.size, 0]} />
          <meshStandardMaterial
            color={sat.color}
            roughness={0.35}
            metalness={0.25}
            flatShading
          />
        </mesh>
      ))}
    </group>
  );
}

export interface HeroSceneCanvasProps {
  scrollProgress: number;
  paused: boolean;
  scanTrigger?: number;
  onContextLost?: () => void;
}

export default function HeroSceneCanvas({
  scrollProgress,
  paused,
  scanTrigger = 0,
  onContextLost,
}: HeroSceneCanvasProps) {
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
      camera={{ position: [0, 0, 5.4], fov: 40 }}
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
      className="h-full w-full"
    >
      <ambientLight intensity={0.9} />
      <directionalLight position={[5, 6, 5]} intensity={1.35} color="#FFFDF5" />
      <directionalLight position={[-4, -3, -2]} intensity={0.45} color="#E2FA84" />
      <SettlementPrismRig
        scrollProgress={scrollProgress}
        paused={paused}
        scanTrigger={scanTrigger}
      />
    </Canvas>
  );
}
