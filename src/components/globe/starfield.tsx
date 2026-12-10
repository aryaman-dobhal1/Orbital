"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { cinematic } from "./shared";

/** Deterministic PRNG so the sky is identical on every visit. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The galactic plane is tilted against the scene so the band crosses the frame diagonally.
const BAND = new THREE.Vector3(0.32, 0.86, -0.4).normalize();

const starVertex = /* glsl */ `
attribute float aSize;
attribute float aPhase;
attribute vec3 aColor;
uniform float uTime;
uniform float uExposure;
uniform float uDpr;
varying float vA;
varying vec3 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.78 + 0.22 * sin(uTime * (0.5 + aPhase) + aPhase * 30.0);
  gl_PointSize = aSize * uDpr;
  vA = tw * uExposure;
  vColor = aColor;
}`;
const starFragment = /* glsl */ `
uniform float uAlpha;
varying float vA;
varying vec3 vColor;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p) * 2.0;
  if (d > 1.0) discard;
  // A sharp core with a soft halo, like a star seen through good optics.
  float core = exp(-d * d * 18.0);
  float halo = exp(-d * d * 3.5) * 0.35;
  gl_FragColor = vec4(vColor, (core + halo) * vA * uAlpha);
}`;

/** Star colours by spectral class, weighted towards what the eye sees in a dark sky. */
const STAR_COLORS = [
  [0.7, 0.8, 1.0, 0.18], // B, blue-white
  [0.86, 0.91, 1.0, 0.42], // A, white
  [1.0, 0.97, 0.9, 0.22], // F/G, yellow-white
  [1.0, 0.85, 0.66, 0.12], // K, orange
  [1.0, 0.72, 0.55, 0.06], // M, red
];

function stars(count: number, rMin: number, rMax: number, sizeMin: number, sizeMax: number, seed: number, bandBias: number) {
  const rnd = mulberry32(seed);
  const pos = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const phase = new Float32Array(count);
  const color = new Float32Array(count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    // Rejection-sample so a share of stars crowd towards the galactic band.
    for (;;) {
      const u = rnd() * 2 - 1;
      const th = rnd() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      v.set(Math.cos(th) * s, u, Math.sin(th) * s);
      const lat = Math.abs(v.dot(BAND));
      if (rnd() < 1 - bandBias * (1 - Math.exp(-lat * lat * 14))) break;
    }
    const r = rMin + (rMax - rMin) * Math.cbrt(rnd());
    pos.set([v.x * r, v.y * r, v.z * r], i * 3);
    size[i] = sizeMin + (sizeMax - sizeMin) * rnd() ** 4;
    phase[i] = rnd();
    let pick = rnd();
    let c = STAR_COLORS[0];
    for (const k of STAR_COLORS) {
      if ((pick -= k[3]) <= 0) {
        c = k;
        break;
      }
    }
    color.set([c[0], c[1], c[2]], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  g.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
  g.setAttribute("aColor", new THREE.BufferAttribute(color, 3));
  return g;
}

const skyVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// Procedural deep sky: a faint Milky Way band with dust lanes, blue and violet nebulosity, and a few
// distant galaxies. Kept dim so it reads as depth, never as a picture behind the planet.
const skyFragment = /* glsl */ `
uniform vec3 uBand;
uniform float uExposure;
varying vec3 vDir;

float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float v = 0.0; float a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return v;
}
float galaxy(vec3 d, vec3 c, vec3 major, float size, float squash) {
  vec3 q = d - c;
  float x = dot(q, major);
  float y = length(q - major * x);
  float r = length(vec2(x, y / squash)) / size;
  return exp(-r * r * 2.0) * 0.6 + exp(-r * r * 40.0);
}

void main() {
  vec3 d = normalize(vDir);
  float lat = dot(d, uBand);

  // Milky Way: a soft band, broken up by dark dust lanes along its middle.
  float band = exp(-lat * lat * 26.0);
  float clouds = fbm(d * 3.2);
  float lanes = smoothstep(0.42, 0.7, fbm(d * 7.5 + 4.0)) * exp(-lat * lat * 160.0);
  float milky = band * (0.35 + 0.9 * clouds) * (1.0 - lanes * 0.85);
  vec3 col = vec3(0.55, 0.6, 0.78) * milky * 0.055;

  // Nebulosity: two broad hues, mostly away from the band.
  float neb = fbm(d * 1.6 + 9.0);
  float neb2 = fbm(d * 2.4 - 3.0);
  col += vec3(0.08, 0.16, 0.42) * smoothstep(0.45, 0.85, neb) * 0.05;
  col += vec3(0.16, 0.12, 0.3) * smoothstep(0.5, 0.88, neb2) * 0.03;

  // Three faint distant galaxies.
  col += vec3(0.75, 0.78, 1.0) * galaxy(d, normalize(vec3(0.7, 0.45, 0.55)), normalize(vec3(0.3, -0.8, 0.5)), 0.022, 0.35) * 0.05;
  col += vec3(1.0, 0.9, 0.8) * galaxy(d, normalize(vec3(-0.6, -0.3, 0.74)), normalize(vec3(0.8, 0.5, 0.3)), 0.012, 0.5) * 0.04;
  col += vec3(0.8, 0.85, 1.0) * galaxy(d, normalize(vec3(-0.2, 0.8, -0.56)), normalize(vec3(0.1, 0.4, 0.9)), 0.009, 0.25) * 0.035;

  // Dither against banding in the darkest gradients.
  col += (hash(d * 913.0) - 0.5) / 255.0;
  gl_FragColor = vec4(col * uExposure, 1.0);
  #include <colorspace_fragment>
}`;

export function Starfield({ dpr }: { dpr: number }) {
  // Far stars sit on a shell; the middle layer is close enough to shift against them as the camera
  // orbits, and the dust closer still. Three depths give the parallax.
  const far = useMemo(() => stars(7000, 140, 170, 0.7, 2.4, 7, 0.55), []);
  const mid = useMemo(() => stars(1400, 30, 60, 0.9, 3.4, 23, 0.3), []);
  const dust = useMemo(() => stars(600, 1.8, 7, 0.8, 2.0, 11, 0), []);
  const mats = useMemo(
    () =>
      [0.95, 0.85, 0.16].map(
        (alpha) =>
          new THREE.ShaderMaterial({
            vertexShader: starVertex,
            fragmentShader: starFragment,
            uniforms: { uTime: { value: 0 }, uExposure: { value: 1 }, uDpr: { value: dpr }, uAlpha: { value: alpha } },
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
      ),
    [dpr],
  );
  const sky = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: skyVertex,
        fragmentShader: skyFragment,
        uniforms: { uBand: { value: BAND }, uExposure: { value: 1 } },
        side: THREE.BackSide,
        depthWrite: false,
      }),
    [],
  );
  const dustRef = useRef<THREE.Points>(null);
  useFrame((state, dt) => {
    // Stars appear first in the intro, before the planet is lit.
    const e = Math.min(1, cinematic.exposure * 1.8 + 0.08);
    for (const m of mats) {
      m.uniforms.uTime.value = state.clock.elapsedTime;
      m.uniforms.uExposure.value = e;
    }
    sky.uniforms.uExposure.value = Math.min(1, cinematic.exposure * 1.4);
    if (dustRef.current) dustRef.current.rotation.y += dt * 0.004;
  });
  return (
    <>
      <mesh material={sky} renderOrder={-10} frustumCulled={false}>
        <sphereGeometry args={[190, 64, 32]} />
      </mesh>
      <points geometry={far} material={mats[0]} frustumCulled={false} renderOrder={-9} />
      <points geometry={mid} material={mats[1]} frustumCulled={false} renderOrder={-9} />
      <points ref={dustRef} geometry={dust} material={mats[2]} frustumCulled={false} />
    </>
  );
}
