"use client";

import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { simNow, useStore } from "@/state/store";
import { gmstAt, sunDirScene } from "@/lib/orbit/frames";
import { stateAt } from "@/lib/orbit/sgp4";
import { engine } from "@/lib/orbit/engine";
import { catalogRef } from "@/lib/catalog/catalog";
import { frame, selectedState, sunDirection } from "./shared";

const right = new THREE.Vector3();
const up = new THREE.Vector3();
const back = new THREE.Vector3();

/**
 * Runs first every frame: samples the simulation clock, the Earth's rotation and the Sun, keeps the
 * worker's two-body pack fresh, and propagates the selected object with SGP4.
 */
export function FrameDriver() {
  const camera = useThree((s) => s.camera);
  useFrame((state) => {
    const st = useStore.getState();
    const t = simNow(st.sim);
    frame.t = t;
    frame.gmst = gmstAt(t);
    frame.clock = state.clock.elapsedTime;

    // Refresh policy: at real speed every 20 s of simulated time; at high speed as fast as the worker
    // can turn a pack around (a few per second); immediately after a jump.
    const cur = engine.current;
    if (engine.ready) {
      const gap = cur ? Math.abs(t - cur.t) : Infinity;
      const since = performance.now() - engine.lastRefRequest;
      if (gap > 20_000 && (since > 150 || gap > 1_800_000)) engine.requestRef(t);
    }
    frame.dt = cur ? (t - cur.t) / 1000 : 0;

    // Sun
    if (st.lighting === "real") {
      const s = sunDirScene(t);
      sunDirection.set(s[0], s[1], s[2]);
    } else {
      back.copy(camera.position).normalize();
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      up.setFromMatrixColumn(camera.matrixWorld, 1);
      if (st.lighting === "night") sunDirection.copy(back).multiplyScalar(-0.93).addScaledVector(right, 0.36).normalize();
      else sunDirection.copy(back).multiplyScalar(0.3).addScaledVector(right, -0.88).addScaledVector(up, 0.36).normalize();
    }

    // Selected object, exact.
    const cat = catalogRef.current;
    if (cat && st.selected !== null) {
      const i = cat.indexOf(st.selected);
      const rec = i >= 0 ? cat.satrec(i) : null;
      selectedState.current = rec ? stateAt(rec, t) : null;
      selectedState.id = st.selected;
    } else {
      selectedState.current = null;
      selectedState.id = null;
    }
  }, -2);
  return null;
}
