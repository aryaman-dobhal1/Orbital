"use client";

import { Suspense, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import * as THREE from "three";
import { useStore } from "@/state/store";
import { toVec } from "@/lib/geo";
import type { Catalog } from "@/lib/catalog/catalog";
import { Earth } from "./earth";
import { Starfield } from "./starfield";
import { FrameDriver } from "./frame-driver";
import { Population } from "./population";
import { OrbitRings } from "./orbit-rings";
import { Tracks } from "./tracks";
import { SelectedModel } from "./models";
import { DensityShells } from "./shells";
import { LabOrbit, Labels, ObserverMarker } from "./overlays";
import { CameraRig, HOME } from "./camera-rig";
import { Picker } from "./picker";
import { ViewOffset } from "./view-offset";

function Scene({ catalog, reduced, dpr }: { catalog: Catalog | null; reduced: boolean; dpr: number }) {
  const shells = useStore((s) => s.layers.shells);
  return (
    <>
      <color attach="background" args={["#03050A"]} />
      <FrameDriver />
      <Starfield dpr={dpr} />
      <Suspense fallback={null}>
        <Earth />
      </Suspense>
      {shells && <DensityShells />}
      {catalog && <Population catalog={catalog} />}
      {catalog && <OrbitRings catalog={catalog} />}
      {catalog && <Tracks />}
      {catalog && <SelectedModel />}
      <ObserverMarker />
      <LabOrbit />
      {catalog && <Labels />}
      <CameraRig reduced={reduced} />
      <ViewOffset />
      {catalog && <Picker catalog={catalog} />}
    </>
  );
}

export function GlobeCanvas({ catalog, reduced }: { catalog: Catalog | null; reduced: boolean }) {
  const low = useStore((s) => s.quality === "low");
  const [dpr, setDpr] = useState(() => Math.min(low ? 1 : 2, window.devicePixelRatio || 1));
  const [x, y, z] = toVec(HOME.lat, HOME.lon, 9);
  return (
    <Canvas
      className="!fixed inset-0 isolate !z-0"
      dpr={low ? 1 : dpr}
      camera={{ fov: 36, near: 0.01, far: 400, position: [x, y, z] }}
      gl={{ antialias: !low, powerPreference: "high-performance", alpha: false }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.NoToneMapping;
      }}
      aria-label="Interactive 3D view of Earth and the cataloged objects in orbit around it"
      role="img"
    >
      <PerformanceMonitor onDecline={() => setDpr(1)} onIncline={() => setDpr(Math.min(2, window.devicePixelRatio || 1))} flipflops={3} />
      <Scene catalog={catalog} reduced={reduced} dpr={low ? 1 : dpr} />
    </Canvas>
  );
}
