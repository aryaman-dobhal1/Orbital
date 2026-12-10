"use client";

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { packedPosition } from "@/lib/orbit/kepler";
import { engine } from "@/lib/orbit/engine";
import type { Catalog } from "@/lib/catalog/catalog";
import { select, useStore } from "@/state/store";
import { sound } from "@/lib/sound";
import { drawState } from "./draw-state";
import { frame } from "./shared";

const v = new THREE.Vector3();
const tmp: [number, number, number] = [0, 0, 0];

/** Screen-space nearest visible object to (x, y) CSS px, or -1. Same two-body maths as the GPU. */
export function pickAt(cat: Catalog, camera: THREE.Camera, w: number, h: number, x: number, y: number, radius = 12) {
  const buf = engine.current?.buf;
  const state = drawState.state;
  if (!buf || !state) return -1;
  const dt = (frame.t - drawState.packT) / 1000;
  const [lo, hi] = useStore.getState().filters.alt;
  const cam = camera.position;
  let best = -1;
  let bestScore = Infinity;
  for (let i = 0; i < cat.n; i++) {
    if (state[i] < 1.5) continue;
    const p = packedPosition(buf, i, dt, tmp);
    if (!p) continue;
    const r = Math.hypot(p[0], p[1], p[2]);
    const alt = (r - 1) * 6371;
    if (alt < lo || alt > hi) continue;
    v.set(p[0], p[1], p[2]).project(camera);
    if (v.z > 1 || v.z < -1) continue;
    const sx = (v.x * 0.5 + 0.5) * w;
    const sy = (-v.y * 0.5 + 0.5) * h;
    const d = Math.hypot(sx - x, sy - y);
    if (d > radius) continue;
    // Hidden behind the Earth? Ray from camera to point against the unit sphere.
    const dx = p[0] - cam.x;
    const dy = p[1] - cam.y;
    const dz = p[2] - cam.z;
    const L = Math.hypot(dx, dy, dz);
    const ux = dx / L;
    const uy = dy / L;
    const uz = dz / L;
    const b = cam.x * ux + cam.y * uy + cam.z * uz;
    const c = cam.x * cam.x + cam.y * cam.y + cam.z * cam.z - 1;
    const disc = b * b - c;
    if (disc > 0) {
      const tHit = -b - Math.sqrt(disc);
      if (tHit > 0 && tHit < L) continue;
    }
    // Prefer highlighted and larger objects slightly.
    const score = d - (state[i] > 2.5 ? 4 : 0) - (cat.cols.cat[i] <= 1 ? 6 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

export function Picker({ catalog }: { catalog: Catalog }) {
  const { camera, gl, size } = useThree();
  useEffect(() => {
    const el = gl.domElement;
    let down: { x: number; y: number; t: number } | null = null;
    let last = 0;
    let raf = 0;
    const local = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || down) return;
      const now = performance.now();
      if (now - last < 70) return;
      last = now;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const p = local(e);
        const i = pickAt(catalog, camera, size.width, size.height, p.x, p.y, 10);
        const id = i >= 0 ? catalog.cols.id[i] : null;
        if (useStore.getState().hovered !== id) useStore.setState({ hovered: id });
        el.style.cursor = id !== null ? "pointer" : "";
      });
    };
    const onDown = (e: PointerEvent) => {
      down = { ...local(e), t: performance.now() };
    };
    const onUp = (e: PointerEvent) => {
      const p = local(e);
      const d = down;
      down = null;
      if (!d || Math.hypot(p.x - d.x, p.y - d.y) > 5 || performance.now() - d.t > 600) return;
      const i = pickAt(catalog, camera, size.width, size.height, p.x, p.y, e.pointerType === "touch" ? 22 : 12);
      if (i >= 0) {
        sound.select();
        select(catalog.cols.id[i]);
      } else if (!useStore.getState().follow) select(null);
    };
    const onLeave = () => useStore.setState({ hovered: null });
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointerleave", onLeave);
      cancelAnimationFrame(raf);
    };
  }, [catalog, camera, gl, size]);
  return null;
}
