"use client";

// Every placed object in one draw call. Positions are solved on the GPU from the worker's two-body pack
// (see lib/orbit/kepler.ts); colour, glyph and size come from the object's category.
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { GLSL_KEPLER, STRIDE } from "@/lib/orbit/kepler";
import { engine } from "@/lib/orbit/engine";
import type { Catalog } from "@/lib/catalog/catalog";
import { CATEGORIES } from "@/lib/catalog/schema";
import { computeState } from "@/lib/catalog/visibility";
import { useStore } from "@/state/store";
import { cinematic, frame } from "./shared";
import { drawState } from "./draw-state";

const vertex = /* glsl */ `
${GLSL_KEPLER}
attribute vec3 aQb;
attribute vec3 aEnm;
attribute float aCat;
attribute float aState;
uniform float uDt;
uniform vec3 uColors[${CATEGORIES.length}];
uniform vec2 uAlt;
uniform float uScale;
uniform float uSelected;
uniform float uHovered;
uniform float uHideSelected;
uniform float uDebrisBoost;
uniform float uReveal;
uniform float uTime;
varying vec3 vColor;
varying float vAlpha;
varying float vCat;
varying float vSize;
varying float vMark;

float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }

void main() {
  float id = float(gl_VertexID);
  bool sel = abs(id - uSelected) < 0.5;
  bool hov = abs(id - uHovered) < 0.5;
  vec3 p = keplerPosition(position, aQb, aEnm, uDt);
  float r = length(p);
  float altKm = (r - 1.0) * 6371.0;
  // Intro reveal: LEO, then MEO, then GEO and beyond light up in turn, each object at its own moment.
  float layer = r < 1.32 ? 0.0 : (r < 5.6 ? 1.0 : 2.0);
  bool revealed = uReveal - layer > hash(id) ;
  bool vis = aEnm.y > 0.0 && aState > 0.5 && altKm >= uAlt.x && altKm <= uAlt.y && revealed;
  if ((!vis && !sel) || (sel && uHideSelected > 0.5) || aEnm.y == 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  int c = int(aCat + 0.5);
  float base = c == 0 ? 8.0 : c == 1 ? 5.0 : c == 10 ? 1.7 : c == 9 ? 2.8 : c == 8 ? 2.3 : 2.6;
  if (c == 10 || c == 9) base *= uDebrisBoost;
  float persp = clamp(3.4 / max(-mv.z, 0.001), 1.15, 5.0);
  float size = base * persp;
  if (aState > 2.5) size *= 1.7;
  if (aState < 1.5) size *= 0.75;
  if (sel || hov) size = max(size * 2.2, 15.0);
  gl_PointSize = size * uScale;
  vSize = gl_PointSize;
  vCat = aCat;
  vColor = uColors[c];
  float a = aState < 1.5 ? 0.16 : (aState > 2.5 ? 1.0 : 0.82);
  if (aState > 2.5) a *= 0.8 + 0.2 * sin(uTime * 3.0 + id);
  // Fresh reveal flash.
  float since = uReveal - layer - hash(id);
  a *= 1.0 + 1.5 * exp(-since * 10.0) * step(0.0, since) * step(uReveal, 2.99);
  vAlpha = a;
  vMark = sel ? 2.0 : (hov ? 1.0 : 0.0);
}`;

// Glyphs: stations are a bright star with a flare; working satellites a body with two solar wings;
// retired payloads a hollow ring; rocket bodies an elongated capsule; debris a small hard shard.
// Below ~6 px every glyph collapses to a soft dot.
const fragment = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
varying float vCat;
varying float vSize;
varying float vMark;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float d = length(c);
  int k = int(vCat + 0.5);
  float a = 0.0;
  if (vMark > 0.5) {
    // Selection reticle: a thin ring with four ticks.
    float ring = smoothstep(0.1, 0.0, abs(d - 0.8));
    float ticks = step(abs(c.x), 0.06) * step(0.55, abs(c.y)) + step(abs(c.y), 0.06) * step(0.55, abs(c.x));
    float core = smoothstep(0.28, 0.0, d);
    a = max(max(ring, ticks * step(d, 1.0)), core);
    gl_FragColor = vec4(mix(vColor, vec3(1.0), 0.6), a * (vMark > 1.5 ? 1.0 : 0.75));
    return;
  }
  if (d > 1.0) discard;
  float soft = smoothstep(1.0, 0.0, d);
  soft *= soft;
  if (vSize < 6.0) {
    a = soft;
  } else if (k == 0) {
    float flare = max(smoothstep(0.08, 0.0, abs(c.x)) * (1.0 - abs(c.y)), smoothstep(0.08, 0.0, abs(c.y)) * (1.0 - abs(c.x)));
    a = max(smoothstep(0.35, 0.0, d), flare * 0.9) + soft * 0.3;
  } else if (k == 8) {
    a = smoothstep(0.12, 0.0, abs(d - 0.55)) + soft * 0.15;
  } else if (k == 9) {
    float e = length(vec2(c.x / 0.38, c.y / 0.92));
    a = smoothstep(1.0, 0.8, e) + soft * 0.2;
  } else if (k == 10 || k == 11) {
    float s = abs(c.x) * 1.2 + abs(c.y) * 0.8;
    a = smoothstep(0.7, 0.55, s) + soft * 0.15;
  } else {
    float body = step(max(abs(c.x), abs(c.y)), 0.24);
    float wing = step(abs(c.y), 0.13) * step(0.34, abs(c.x)) * step(abs(c.x), 0.98);
    a = max(body, wing * 0.85) + soft * 0.25;
  }
  gl_FragColor = vec4(vColor, clamp(a, 0.0, 1.0) * vAlpha);
}`;

export function Population({ catalog }: { catalog: Catalog }) {
  const dpr = useThree((s) => s.viewport.dpr);
  const { geometry, ib, stateAttr } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const ib = new THREE.InterleavedBuffer(new Float32Array(catalog.n * STRIDE), STRIDE);
    ib.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", new THREE.InterleavedBufferAttribute(ib, 3, 0));
    g.setAttribute("aQb", new THREE.InterleavedBufferAttribute(ib, 3, 3));
    g.setAttribute("aEnm", new THREE.InterleavedBufferAttribute(ib, 3, 6));
    g.setAttribute("aCat", new THREE.BufferAttribute(Float32Array.from(catalog.cols.cat), 1));
    const stateAttr = new THREE.BufferAttribute(new Float32Array(catalog.n), 1);
    stateAttr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aState", stateAttr);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1000);
    return { geometry: g, ib, stateAttr };
  }, [catalog]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: {
          uDt: { value: 0 },
          uColors: { value: CATEGORIES.map((c) => new THREE.Color(c.color)) },
          uAlt: { value: new THREE.Vector2(0, 1e6) },
          uScale: { value: 1 },
          uDebrisBoost: { value: 1 },
          uSelected: { value: -1 },
          uHovered: { value: -1 },
          uHideSelected: { value: 0 },
          uReveal: { value: 3 },
          uTime: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [],
  );

  // New two-body pack from the worker → GPU.
  useEffect(() => {
    const apply = (f: { buf: Float32Array; t: number }) => {
      if (f.buf.length !== ib.array.length) return;
      (ib.array as Float32Array).set(f.buf);
      ib.needsUpdate = true;
      drawState.packT = f.t;
    };
    if (engine.current) apply(engine.current);
    return engine.onRef(apply);
  }, [ib]);

  // Filters, highlights and multi-selection → per-object state.
  const filters = useStore((s) => s.filters);
  const highlight = useStore((s) => s.highlight);
  const multi = useStore((s) => s.multi);
  const version = useCatalogVersion(catalog);
  useEffect(() => {
    computeState(catalog, filters, highlight, multi, stateAttr.array as Float32Array<ArrayBuffer>);
    stateAttr.needsUpdate = true;
    drawState.state = stateAttr.array as Float32Array;
    drawState.version++;
  }, [catalog, filters, highlight, multi, stateAttr, version]);

  const colors = useStore((s) => s.colors);
  useEffect(() => {
    (material.uniforms.uColors.value as THREE.Color[]).forEach((c, i) => c.set(colors[i]));
  }, [colors, material]);

  useFrame(() => {
    const st = useStore.getState();
    const u = material.uniforms;
    // dt relative to the pack actually on the GPU.
    u.uDt.value = (frame.t - drawState.packT) / 1000;
    u.uAlt.value.set(st.filters.alt[0], st.filters.alt[1]);
    u.uScale.value = dpr * st.markerScale;
    // The debris view is about fragments: draw them big enough to see against the night side.
    u.uDebrisBoost.value += ((st.mode === "debris" ? 1.9 : 1) - u.uDebrisBoost.value) * 0.1;
    u.uSelected.value = st.selected !== null ? catalog.indexOf(st.selected) : -1;
    u.uHovered.value = st.hovered !== null ? catalog.indexOf(st.hovered) : -1;
    u.uHideSelected.value = st.follow ? 1 : 0;
    u.uReveal.value = cinematic.reveal * 3;
    u.uTime.value = frame.clock;
  });

  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={5} />;
}

export function useCatalogVersion(cat: Catalog) {
  return useSyncExternalStore(
    (cb) => cat.on(cb),
    () => cat.version,
    () => 0,
  );
}
