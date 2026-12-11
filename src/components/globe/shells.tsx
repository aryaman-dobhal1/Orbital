"use client";

// Density shells: one translucent sphere per 50 km altitude band from 100 to 2,000 km, brightness
// proportional to the number of cataloged objects whose mean altitude falls in the band (SATCAT, all
// on-orbit objects, including those without public elements). Radii are to scale; brightness is not
// a physical density, just a count per band.
import { useEffect, useMemo, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { loadStats, type Stats } from "@/lib/catalog/stats";
import { useStore } from "@/state/store";

const vertex = /* glsl */ `
varying vec3 vN;
varying vec3 vP;
void main() {
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vP = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const fragment = /* glsl */ `
uniform vec3 uColor;
uniform float uDensity;
uniform float uOpacity;
varying vec3 vN;
varying vec3 vP;
void main() {
  vec3 view = normalize(cameraPosition - vP);
  float rim = pow(1.0 - abs(dot(normalize(vN), view)), 4.0);
  // Dozens of shells add up: keep each one faint so the planet and the fragments stay readable.
  gl_FragColor = vec4(uColor, (0.006 + rim * 0.05) * uDensity * uOpacity);
}`;

export function DensityShells() {
  const [stats, setStats] = useState<Stats | null>(null);
  useEffect(() => {
    loadStats().then(setStats, () => {});
  }, []);
  const debrisOnly = useStore((s) => s.mode === "debris");
  const shells = useMemo(() => {
    if (!stats) return [];
    const totals = stats.altitude.map((b) => (debrisOnly ? b.DEB + b["R/B"] : b.PAY + b.DEB + b["R/B"] + b.UNK));
    const max = Math.max(...totals);
    return stats.altitude.map((b, k) => {
      const t = totals[k] / max;
      const m = new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: { uColor: { value: new THREE.Color().lerpColors(new THREE.Color("#FFB547"), new THREE.Color("#FF4057"), Math.min(1, t * 1.4)) }, uDensity: { value: Math.pow(t, 0.8) }, uOpacity: { value: 0 } },
        transparent: true,
        depthWrite: false,
        side: THREE.FrontSide,
        blending: THREE.AdditiveBlending,
      });
      return { r: 1 + (b.lo + 25) / 6371, m, key: b.lo };
    });
  }, [stats, debrisOnly]);
  useEffect(() => () => shells.forEach((s) => s.m.dispose()), [shells]);
  useFrame((_, dt) => {
    for (const s of shells) s.m.uniforms.uOpacity.value = Math.min(1, s.m.uniforms.uOpacity.value + dt * 0.8);
  });
  return (
    <>
      {shells.map((s) => (
        <mesh key={s.key} material={s.m} scale={s.r} renderOrder={2}>
          <sphereGeometry args={[1, 96, 48]} />
        </mesh>
      ))}
    </>
  );
}
