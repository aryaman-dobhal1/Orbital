"use client";

// Trajectories from SGP4 (not the two-body render path): the orbit in space, the ground track on the
// Earth, the coverage footprint and the nadir line, for the selected object and any compared objects.
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { sampleTrack, stateAt, type TrackPoint } from "@/lib/orbit/sgp4";
import { toVec } from "@/lib/geo";
import { catalogRef } from "@/lib/catalog/catalog";
import { useStore } from "@/state/store";
import { EarthFrame } from "./earth";
import { frame, selectedState } from "./shared";

const lineVertex = /* glsl */ `
attribute float aT;
uniform float uNow;
uniform float uPeriod;
uniform float uTime;
varying float vRel;
varying float vFlow;
void main() {
  vRel = aT - uNow;
  // Dashes drift forward along the direction of travel.
  vFlow = fract(aT / max(uPeriod, 1.0) * 40.0 - uTime * 0.6);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const lineFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uPast;
uniform float uFuture;
uniform float uOpacity;
uniform float uDashed;
varying float vRel;
varying float vFlow;
void main() {
  float a;
  vec3 c = uColor;
  if (vRel < 0.0) {
    float k = clamp(-vRel / max(uPast, 1.0), 0.0, 1.0);
    a = mix(0.55, 0.06, k);
    c = mix(uColor, vec3(0.5, 0.6, 0.75), 0.45);
  } else {
    float k = clamp(vRel / max(uFuture, 1.0), 0.0, 1.0);
    a = mix(1.0, 0.25, k);
    float dash = smoothstep(0.0, 0.08, vFlow) * smoothstep(0.75, 0.55, vFlow);
    a *= mix(1.0, 0.35 + 0.65 * dash, uDashed);
  }
  // A bright head at the present moment.
  a += exp(-abs(vRel) / 25.0) * 0.6;
  gl_FragColor = vec4(c, a * uOpacity);
}`;

function lineMaterial(color: string, dashed: boolean) {
  return new THREE.ShaderMaterial({
    vertexShader: lineVertex,
    fragmentShader: lineFragment,
    uniforms: {
      uNow: { value: 0 },
      uPeriod: { value: 5400 },
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(color) },
      uPast: { value: 1 },
      uFuture: { value: 1 },
      uOpacity: { value: 1 },
      uDashed: { value: dashed ? 1 : 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

type Sampled = { at: number; pts: TrackPoint[]; key: string };

function useSampled(id: number, past: number, future: number) {
  const ref = useRef<Sampled | null>(null);
  const version = useRef(0);
  const sample = () => {
    const cat = catalogRef.current;
    const i = cat ? cat.indexOf(id) : -1;
    const rec = i >= 0 ? cat!.satrec(i) : null;
    if (!rec) return;
    const t = frame.t;
    const span = (past + future) * 60_000;
    const period = cat!.period[i];
    const steps = Math.round(Math.min(900, Math.max(160, ((past + future) / Math.max(period, 1)) * 260)));
    ref.current = { at: t, pts: sampleTrack(rec, t - past * 60_000, t + future * 60_000, steps), key: `${id}:${past}:${future}:${span}` };
    version.current++;
  };
  return { ref, version, sample };
}

export function Track({ id, color, past, future, ground = true, footprint = false, nadir = false, primary = false }: { id: number; color: string; past: number; future: number; ground?: boolean; footprint?: boolean; nadir?: boolean; primary?: boolean }) {
  const { ref, version, sample } = useSampled(id, past, future);
  const orbitGeo = useMemo(() => new THREE.BufferGeometry(), []);
  const groundGeo = useMemo(() => new THREE.BufferGeometry(), []);
  const nodesGeo = useMemo(() => new THREE.BufferGeometry(), []);
  const orbitMat = useMemo(() => lineMaterial(color, true), [color]);
  const groundMat = useMemo(() => lineMaterial(color, false), [color]);
  const orbitLine = useMemo(() => Object.assign(new THREE.Line(orbitGeo, orbitMat), { frustumCulled: false, renderOrder: 6 }), [orbitGeo, orbitMat]);
  const groundLine = useMemo(() => Object.assign(new THREE.Line(groundGeo, groundMat), { frustumCulled: false, renderOrder: 4 }), [groundGeo, groundMat]);
  const built = useRef(-1);
  useEffect(
    () => () => {
      orbitGeo.dispose();
      groundGeo.dispose();
      nodesGeo.dispose();
      orbitMat.dispose();
      groundMat.dispose();
    },
    [orbitGeo, groundGeo, nodesGeo, orbitMat, groundMat],
  );
  useEffect(() => {
    ref.current = null;
  }, [id, past, future, ref]);

  useFrame(() => {
    const s = ref.current;
    const span = (past + future) * 60_000;
    // Resample when the window has slid by 4% of its length (or after a jump).
    if (!s || Math.abs(frame.t - s.at) > span * 0.04) sample();
    const cur = ref.current;
    if (!cur) return;
    if (built.current !== version.current) {
      built.current = version.current;
      const n = cur.pts.length;
      const pos = new Float32Array(n * 3);
      const gpos = new Float32Array(n * 3);
      const at = new Float32Array(n);
      const nodes: number[] = [];
      for (let k = 0; k < n; k++) {
        const p = cur.pts[k];
        pos.set(p.scene, k * 3);
        gpos.set(toVec(p.lat, p.lon, 1.0035), k * 3);
        at[k] = (p.t - cur.at) / 1000;
        // Ascending node: the ground track crosses the equator northbound.
        if (k > 0 && cur.pts[k - 1].lat < 0 && p.lat >= 0 && Math.abs(p.lon - cur.pts[k - 1].lon) < 90) nodes.push(...toVec(0, p.lon, 1.004));
      }
      orbitGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      orbitGeo.setAttribute("aT", new THREE.BufferAttribute(at, 1));
      groundGeo.setAttribute("position", new THREE.BufferAttribute(gpos, 3));
      groundGeo.setAttribute("aT", new THREE.BufferAttribute(at.slice(), 1));
      nodesGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(nodes), 3));
      orbitGeo.computeBoundingSphere();
      groundGeo.computeBoundingSphere();
    }
    const cat = catalogRef.current;
    const i = cat ? cat.indexOf(id) : -1;
    const period = i >= 0 ? cat!.period[i] * 60 : 5400;
    for (const m of [orbitMat, groundMat]) {
      m.uniforms.uNow.value = (frame.t - cur.at) / 1000;
      m.uniforms.uPeriod.value = period;
      m.uniforms.uTime.value = frame.clock;
      m.uniforms.uPast.value = past * 60;
      m.uniforms.uFuture.value = future * 60;
      m.uniforms.uOpacity.value = primary ? 1 : 0.75;
    }
  });

  return (
    <>
      <primitive object={orbitLine} />
      {ground && (
        <EarthFrame>
          <primitive object={groundLine} />
          <points geometry={nodesGeo} frustumCulled={false} renderOrder={4}>
            <pointsMaterial color={color} size={5} sizeAttenuation={false} transparent opacity={0.9} depthWrite={false} />
          </points>
          {footprint && <Footprint id={id} color={color} />}
        </EarthFrame>
      )}
      {nadir && <NadirLine color={color} />}
    </>
  );
}

/** Area of the Earth from which the object is above the horizon: a cap of angular radius acos(R / (R + h)). */
function Footprint({ id, color }: { id: number; color: string }) {
  const ref = useRef<THREE.LineLoop>(null);
  const geo = useMemo(() => new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(128 * 3), 3)), []);
  const fill = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const cat = catalogRef.current;
    const i = cat ? cat.indexOf(id) : -1;
    const rec = i >= 0 ? cat!.satrec(i) : null;
    const s = selectedState.id === id && selectedState.current ? selectedState.current : rec ? stateAt(rec, frame.t) : null;
    if (!s || !ref.current) return;
    const lam = Math.acos(6371 / (6371 + Math.max(s.alt, 1)));
    const c = new THREE.Vector3(...toVec(s.lat, s.lon));
    const east = new THREE.Vector3(0, 1, 0).cross(c).normalize();
    if (east.lengthSq() < 1e-6) east.set(1, 0, 0);
    const north = new THREE.Vector3().crossVectors(c, east).normalize();
    const arr = geo.attributes.position.array as Float32Array;
    const tmp = new THREE.Vector3();
    for (let k = 0; k < 128; k++) {
      const a = (k / 128) * Math.PI * 2;
      tmp
        .copy(c)
        .multiplyScalar(Math.cos(lam))
        .addScaledVector(east, Math.sin(lam) * Math.cos(a))
        .addScaledVector(north, Math.sin(lam) * Math.sin(a))
        .multiplyScalar(1.004);
      arr.set([tmp.x, tmp.y, tmp.z], k * 3);
    }
    geo.attributes.position.needsUpdate = true;
    if (fill.current) {
      fill.current.position.copy(c).multiplyScalar(Math.cos(lam) * 1.003);
      fill.current.lookAt(c.clone().multiplyScalar(2));
      fill.current.scale.setScalar(Math.sin(lam) * 1.003);
    }
  });
  return (
    <>
      <lineLoop ref={ref} geometry={geo} frustumCulled={false}>
        <lineBasicMaterial color={color} transparent opacity={0.8} depthWrite={false} />
      </lineLoop>
      <mesh ref={fill} renderOrder={3}>
        <circleGeometry args={[1, 96]} />
        <meshBasicMaterial color={color} transparent opacity={0.07} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </>
  );
}

/** A line straight down from the selected object to the point beneath it. */
function NadirLine({ color }: { color: string }) {
  const geo = useMemo(() => new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3)), []);
  useFrame(() => {
    const s = selectedState.current;
    if (!s) return;
    const p = s.scene;
    const l = Math.hypot(...p);
    const arr = geo.attributes.position.array as Float32Array;
    arr.set([p[0], p[1], p[2], (p[0] / l) * 1.002, (p[1] / l) * 1.002, (p[2] / l) * 1.002]);
    geo.attributes.position.needsUpdate = true;
  });
  return (
    <lineSegments geometry={geo} frustumCulled={false}>
      <lineBasicMaterial color={color} transparent opacity={0.45} depthWrite={false} />
    </lineSegments>
  );
}

/** Tracks for everything currently selected, compared or in focus. */
export function Tracks() {
  const selected = useStore((s) => s.selected);
  const multi = useStore((s) => s.multi);
  const encounter = useStore((s) => s.encounter);
  const track = useStore((s) => s.track);
  const layers = useStore((s) => s.layers);
  const colors = useStore((s) => s.colors);
  const cat = catalogRef.current;
  const colorOf = (id: number) => {
    const i = cat?.indexOf(id) ?? -1;
    return i >= 0 ? colors[cat!.cols.cat[i]] : "#38BDF8";
  };
  const others = [...new Set([...multi, ...(encounter ? [encounter.a, encounter.b] : [])])].filter((id) => id !== selected).slice(0, 12);
  return (
    <>
      {selected !== null && <Track key={`sel-${selected}`} id={selected} color={colorOf(selected)} past={track.past} future={track.future} ground={layers.groundTrack} footprint={layers.footprint} nadir primary />}
      {others.map((id, k) => (
        <Track key={`o-${id}`} id={id} color={encounter && !multi.includes(id) ? (k === 0 ? "#FFB547" : "#FF4057") : colorOf(id)} past={Math.min(track.past, 30)} future={track.future} ground={layers.groundTrack && others.length <= 4} />
      ))}
    </>
  );
}
