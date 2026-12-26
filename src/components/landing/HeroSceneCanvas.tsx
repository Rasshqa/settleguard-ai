"use client";

import { useEffect, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import type { Group, Mesh } from "three";

interface SceneRigProps {
  scrollProgress: number;
  paused: boolean;
}

function SettlementPrismRig({ scrollProgress, paused }: SceneRigProps) {
  const rootRef = useRef<Group>(null);
  const prismRef = useRef<Mesh>(null);
  const plateTopRef = useRef<Mesh>(null);
  const plateMidRef = useRef<Mesh>(null);
  const plateBotRef = useRef<Mesh>(null);
  const ringRef = useRef<Mesh>(null);
  const smoothScrollRef = useRef(0);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    if (paused) return;

    smoothScrollRef.current += (scrollProgress - smoothScrollRef.current) * Math.min(1, dt * 6);
    const s = smoothScrollRef.current;

    if (rootRef.current) {
      const targetRotX = state.pointer.y * 0.22 + s * 0.45;
      const targetRotY = state.pointer.x * 0.34 + s * 1.15;
      rootRef.current.rotation.x += (targetRotX - rootRef.current.rotation.x) * Math.min(1, dt * 5);
      rootRef.current.rotation.y += (targetRotY - rootRef.current.rotation.y) * Math.min(1, dt * 5);
    }

    const t = state.clock.elapsedTime;

    if (prismRef.current) {
      prismRef.current.rotation.y += dt * 0.42;
      prismRef.current.position.y = Math.sin(t * 1.2) * 0.09;
    }

    if (plateTopRef.current) {
      plateTopRef.current.position.y = 1.05 + s * 0.55 + Math.sin(t * 1.1 + 0.5) * 0.06;
      plateTopRef.current.position.x = -0.35 - s * 0.22;
      plateTopRef.current.rotation.z = -0.14 + s * 0.1;
    }

    if (plateMidRef.current) {
      plateMidRef.current.position.y = -0.05 + Math.sin(t * 0.9 + 1.8) * 0.05;
      plateMidRef.current.position.x = 0.45 + s * 0.26;
      plateMidRef.current.rotation.z = 0.12 - s * 0.08;
    }

    if (plateBotRef.current) {
      plateBotRef.current.position.y = -1.12 - s * 0.4 + Math.sin(t * 1.0 + 3.0) * 0.05;
      plateBotRef.current.position.x = -0.22 - s * 0.14;
      plateBotRef.current.rotation.z = 0.08 + s * 0.12;
    }

    if (ringRef.current) {
      ringRef.current.rotation.z += dt * 0.22;
    }
  });

  return (
    <group ref={rootRef}>
      <mesh ref={prismRef} castShadow={false}>
        <octahedronGeometry args={[1.08, 0]} />
        <meshStandardMaterial
          color="#E2FA84"
          emissive="#E2FA84"
          emissiveIntensity={0.22}
          roughness={0.28}
          metalness={0.18}
          flatShading
        />
      </mesh>

      <mesh ref={ringRef} rotation={[Math.PI * 0.4, Math.PI * 0.12, 0]}>
        <torusGeometry args={[1.95, 0.022, 8, 56]} />
        <meshBasicMaterial color="#232323" transparent opacity={0.42} />
      </mesh>

      <mesh rotation={[-Math.PI * 0.28, Math.PI * 0.26, 0]}>
        <torusGeometry args={[1.65, 0.014, 6, 48]} />
        <meshBasicMaterial color="#595852" transparent opacity={0.32} />
      </mesh>

      <mesh ref={plateTopRef} position={[-0.35, 1.05, 0.55]} rotation={[0.24, -0.35, -0.14]}>
        <boxGeometry args={[1.55, 0.14, 0.96]} />
        <meshStandardMaterial color="#232323" roughness={0.48} metalness={0.32} />
      </mesh>

      <mesh ref={plateMidRef} position={[0.45, -0.05, -0.45]} rotation={[-0.22, 0.36, 0.12]}>
        <boxGeometry args={[1.7, 0.12, 1.05]} />
        <meshStandardMaterial color="#F7F5EE" roughness={0.62} metalness={0.05} />
      </mesh>

      <mesh ref={plateBotRef} position={[-0.22, -1.12, 0.35]} rotation={[0.18, 0.28, 0.08]}>
        <boxGeometry args={[1.4, 0.14, 0.88]} />
        <meshStandardMaterial color="#1A1A1A" roughness={0.42} metalness={0.38} />
      </mesh>
    </group>
  );
}

export interface HeroSceneCanvasProps {
  scrollProgress: number;
  paused: boolean;
  onContextLost?: () => void;
}

export default function HeroSceneCanvas({
  scrollProgress,
  paused,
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
      <SettlementPrismRig scrollProgress={scrollProgress} paused={paused} />
    </Canvas>
  );
}
