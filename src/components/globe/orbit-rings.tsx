"use client";

// Orbit rings for a set of objects (a constellation, a regime, the GEO belt…): each object's current
// two-body ellipse, with a comet tail that trails behind the object so direction of travel is visible.
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { engine } from "@/lib/orbit/engine";
import { STRIDE } from "@/lib/orbit/kepler";
import type { Catalog } from "@/lib/catalog/catalog";
import { useStore } from "@/state/store";
import { cinematic, frame } from "./shared";
import { drawState } from "./draw-state";

export const MAX_RINGS = 2500;
const SEG = 120;

const vertex = /* glsl */ `
attribute float aMv;
attribute vec2 aObj;
attribute vec3 aColor;
uniform float uDt;
varying float vTrail;
varying vec3 vColor;
void main() {
  float m = aObj.y + aObj.x * uDt;
  vTrail = mod(m - aMv, 6.28318530718) / 6.28318530718;
  vColor = aColor;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const fragment = /* glsl */ `
uniform float uBase;
uniform float uTail;
uniform float uOpacity;
varying float vTrail;
varying vec3 vColor;
void main() {
  float a = uBase + uTail * exp(-vTrail * 16.0);
  gl_FragColor = vec4(vColor, a * uOpacity);
}`;

/** Which objects get rings: a highlight set, else the visible filter result when small enough. */
export function ringSet(cat: Catalog): number[] {
  const st = useStore.getState();
  const state = drawState.state;
  if (st.highlight && st.highlight.ids.length <= MAX_RINGS) return st.highlight.ids.map((id) => cat.indexOf(id)).filter((i) => i >= 0);
  if (!st.layers.orbits || !state) return [];
  const out: number[] = [];
  for (let i = 0; i < cat.n && out.length <= MAX_RINGS; i++) if (state[i] >= 2) out.push(i);
  return out.length > MAX_RINGS ? [] : out;
}

export function OrbitRings({ catalog }: { catalog: Catalog }) {
  const geo = useMemo(() => new THREE.BufferGeometry(), []);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: { uDt: { value: 0 }, uBase: { value: 0.05 }, uTail: { value: 0.7 }, uOpacity: { value: 1 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [],
  );
  const built = useRef({ key: "", at: 0, packT: 0 });
  const builtT = useRef(0);
  const highlight = useStore((s) => s.highlight);
  const orbits = useStore((s) => s.layers.orbits);
  const filters = useStore((s) => s.filters);
  const colors = useStore((s) => s.colors);
  useEffect(() => {
    built.current.key = "";
  }, [highlight, orbits, filters, colors]);
  useEffect(() => () => geo.dispose(), [geo]);

  useFrame(() => {
    const pack = engine.current;
    if (!pack || pack.buf.length !== catalog.n * STRIDE) return;
    const now = performance.now();
    const st = useStore.getState();
    const key = `${drawState.version}:${st.highlight?.label ?? ""}:${st.layers.orbits}`;
    // Rebuild when the set changes, and every few seconds so the ellipses follow nodal drift.
    if (key !== built.current.key || (now - built.current.at > 4000 && pack.t !== built.current.packT)) {
      const set = ringSet(catalog);
      const n = set.length;
      const pos = new Float32Array(n * SEG * 2 * 3);
      const mv = new Float32Array(n * SEG * 2);
      const obj = new Float32Array(n * SEG * 2 * 2);
      const col = new Float32Array(n * SEG * 2 * 3);
      const c = new THREE.Color();
      let v = 0;
      const buf = pack.buf;
      for (const i of set) {
        const o = i * STRIDE;
        const e = buf[o + 6];
        const nn = buf[o + 7];
        if (nn === 0) continue;
        c.set(st.colors[catalog.cols.cat[i]]);
        let px = 0;
        let py = 0;
        let pz = 0;
        let pm = 0;
        for (let k = 0; k <= SEG; k++) {
          const E = (k / SEG) * Math.PI * 2;
          const ce = Math.cos(E) - e;
          const se = Math.sin(E);
          const x = buf[o] * ce + buf[o + 3] * se;
          const y = buf[o + 1] * ce + buf[o + 4] * se;
          const z = buf[o + 2] * ce + buf[o + 5] * se;
          const m = E - e * Math.sin(E);
          if (k > 0) {
            for (const [X, Y, Z, M] of [
              [px, py, pz, pm],
              [x, y, z, m],
            ]) {
              pos[v * 3] = X;
              pos[v * 3 + 1] = Y;
              pos[v * 3 + 2] = Z;
              mv[v] = M;
              obj[v * 2] = nn;
              obj[v * 2 + 1] = buf[o + 8];
              col[v * 3] = c.r;
              col[v * 3 + 1] = c.g;
              col[v * 3 + 2] = c.b;
              v++;
            }
          }
          px = x;
          py = y;
          pz = z;
          pm = m;
        }
      }
      geo.setAttribute("position", new THREE.BufferAttribute(pos.subarray(0, v * 3), 3));
      geo.setAttribute("aMv", new THREE.BufferAttribute(mv.subarray(0, v), 1));
      geo.setAttribute("aObj", new THREE.BufferAttribute(obj.subarray(0, v * 2), 2));
      geo.setAttribute("aColor", new THREE.BufferAttribute(col.subarray(0, v * 3), 3));
      geo.setDrawRange(0, v);
      built.current = { key, at: now, packT: pack.t };
      builtT.current = pack.t;
      // Fainter rings when there are many of them.
      material.uniforms.uBase.value = n > 1500 ? 0.006 : n > 800 ? 0.009 : n > 200 ? 0.025 : n > 40 ? 0.06 : 0.14;
      material.uniforms.uTail.value = n > 1500 ? 0.16 : n > 800 ? 0.22 : n > 200 ? 0.45 : 0.7;
    }
    material.uniforms.uDt.value = (frame.t - builtT.current) / 1000;
    material.uniforms.uOpacity.value = cinematic.rings;
  });

  return <lineSegments geometry={geo} material={material} frustumCulled={false} renderOrder={4} />;
}
