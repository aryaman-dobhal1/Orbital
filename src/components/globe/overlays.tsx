"use client";

// Observer location, the selected pass, the Simulation Lab's hypothetical orbit, and on-globe labels.
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { useStore } from "@/state/store";
import { toVec } from "@/lib/geo";
import { labGround, labScene, labSummary } from "@/lib/orbit/lab";
import { packedPosition } from "@/lib/orbit/kepler";
import { engine } from "@/lib/orbit/engine";
import { catalogRef } from "@/lib/catalog/catalog";
import { CSS_ID, ISS_ID } from "@/lib/catalog/schema";
import { stateAt } from "@/lib/orbit/sgp4";
import { EarthFrame } from "./earth";
import { frame, selectedState } from "./shared";
import { drawState } from "./draw-state";

/* ── Observer ─────────────────────────────────────────────── */

export function ObserverMarker() {
  const obs = useStore((s) => s.observer);
  const pass = useStore((s) => s.pass);
  const ring = useRef<THREE.Mesh>(null);
  const pos = useMemo(() => (obs ? new THREE.Vector3(...toVec(obs.lat, obs.lon, 1.0015)) : null), [obs]);
  const passLine = useMemo(() => {
    if (!pass) return null;
    const pts = pass.path.map((p) => new THREE.Vector3(...toVec(p.lat, p.lon, 1.004)));
    return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: "#FFB547", transparent: true, opacity: 0.95, depthWrite: false }));
  }, [pass]);
  useEffect(() => () => passLine?.geometry.dispose(), [passLine]);
  useFrame(() => {
    if (!ring.current || !pos) return;
    const k = (frame.clock * 0.6) % 1;
    ring.current.scale.setScalar(0.004 + k * 0.03);
    (ring.current.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.8;
  });
  if (!obs || !pos) return null;
  const n = pos.clone().normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
  return (
    <EarthFrame>
      <group position={pos} quaternion={q}>
        <mesh>
          <circleGeometry args={[0.0045, 24]} />
          <meshBasicMaterial color="#FFB547" transparent opacity={0.95} depthWrite={false} />
        </mesh>
        <mesh ref={ring}>
          <ringGeometry args={[0.9, 1, 48]} />
          <meshBasicMaterial color="#FFB547" transparent opacity={0.7} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 0, 0.02]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.0007, 0.0007, 0.04, 6]} />
          <meshBasicMaterial color="#FFB547" transparent opacity={0.8} />
        </mesh>
        <Html position={[0, 0, 0.045]} center zIndexRange={[15, 0]} style={{ pointerEvents: "none" }}>
          <div className="whitespace-nowrap rounded-full bg-obsidian/75 px-2 py-[2px] text-[11.5px] text-amber backdrop-blur-sm">{obs.name}</div>
        </Html>
      </group>
      {passLine && <primitive object={passLine} />}
    </EarthFrame>
  );
}

/* ── Simulation Lab ───────────────────────────────────────── */

export function LabOrbit() {
  const lab = useStore((s) => s.lab);
  const orbitGeo = useMemo(() => new THREE.BufferGeometry(), []);
  const groundGeo = useMemo(() => new THREE.BufferGeometry(), []);
  const orbitLine = useMemo(() => Object.assign(new THREE.Line(orbitGeo, new THREE.LineBasicMaterial({ color: "#A78BFA", transparent: true, opacity: 0.9, depthWrite: false })), { frustumCulled: false }), [orbitGeo]);
  const groundLine = useMemo(() => Object.assign(new THREE.Line(groundGeo, new THREE.LineBasicMaterial({ color: "#A78BFA", transparent: true, opacity: 0.55, depthWrite: false })), { frustumCulled: false }), [groundGeo]);
  const marker = useRef<THREE.Group>(null);
  const lastBuild = useRef(0);
  useEffect(() => {
    lastBuild.current = 0;
  }, [lab]);
  useFrame(() => {
    if (!lab) return;
    const sum = labSummary(lab);
    const T = sum.period * 60_000;
    if (!lastBuild.current || Math.abs(frame.t - lastBuild.current) > T * 0.25) {
      lastBuild.current = frame.t;
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 256; k++) pts.push(new THREE.Vector3(...labScene(lab, frame.t + (k / 256) * T)));
      orbitGeo.setFromPoints(pts);
      const gp: THREE.Vector3[] = [];
      for (let k = 0; k <= 400; k++) {
        const g = labGround(lab, frame.t + (k / 400) * T * 1.5);
        gp.push(new THREE.Vector3(...toVec(g.lat, g.lon, 1.004)));
      }
      groundGeo.setFromPoints(gp);
    }
    if (marker.current) marker.current.position.set(...labScene(lab, frame.t));
  });
  if (!lab) return null;
  return (
    <>
      <primitive object={orbitLine} />
      <group ref={marker}>
        <mesh>
          <sphereGeometry args={[0.009, 16, 12]} />
          <meshBasicMaterial color="#A78BFA" />
        </mesh>
        <Html center zIndexRange={[14, 0]} style={{ pointerEvents: "none", transform: "translate(0, -20px)" }}>
          <div className="whitespace-nowrap rounded-full bg-obsidian/70 px-2 py-[2px] text-[11.5px] text-violet backdrop-blur-sm">Your hypothetical orbit</div>
        </Html>
      </group>
      <EarthFrame>
        <primitive object={groundLine} />
      </EarthFrame>
    </>
  );
}

/* ── Labels ───────────────────────────────────────────────── */

function FollowLabel({ id, name, sub, tone, use }: { id: number; name: string; sub?: string; tone: string; use: "selected" | "hover" | "fixed" }) {
  const g = useRef<THREE.Group>(null);
  const tmp = useMemo<[number, number, number]>(() => [0, 0, 0], []);
  useFrame(() => {
    const cat = catalogRef.current;
    if (!g.current || !cat) return;
    if (use === "selected" && selectedState.current) {
      g.current.position.set(...selectedState.current.scene);
      g.current.visible = true;
      return;
    }
    const i = cat.indexOf(id);
    const buf = engine.current?.buf;
    if (i < 0 || !buf) return;
    if (use === "fixed") {
      const rec = cat.satrec(i);
      const s = rec ? stateAt(rec, frame.t) : null;
      if (s) g.current.position.set(...s.scene);
      return;
    }
    const p = packedPosition(buf, i, (frame.t - drawState.packT) / 1000, tmp);
    if (p) g.current.position.set(...p);
  });
  return (
    <group ref={g}>
      <Html center zIndexRange={[14, 0]} occlude={false} style={{ pointerEvents: "none", transform: "translate(0, -22px)" }}>
        <div className="flex flex-col items-center">
          <div className="flex items-center gap-1.5 whitespace-nowrap rounded-full bg-obsidian/70 py-[2px] pl-1.5 pr-2 text-[11.5px] text-white/90 backdrop-blur-sm">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: tone }} />
            {name}
          </div>
          {sub && <div className="mt-0.5 whitespace-nowrap text-[10.5px] text-silver/80">{sub}</div>}
        </div>
      </Html>
    </group>
  );
}

export function Labels() {
  const selected = useStore((s) => s.selected);
  const hovered = useStore((s) => s.hovered);
  const labels = useStore((s) => s.layers.labels);
  const follow = useStore((s) => s.follow);
  const colors = useStore((s) => s.colors);
  const intro = useStore((s) => s.introActive);
  const cat = catalogRef.current;
  if (!cat || intro) return null;
  const name = (id: number) => cat.cols.name[cat.indexOf(id)] ?? String(id);
  const tone = (id: number) => colors[cat.cols.cat[cat.indexOf(id)]] ?? "#EAF4FF";
  return (
    <>
      {hovered !== null && hovered !== selected && <FollowLabel id={hovered} name={name(hovered)} sub={`#${hovered}`} tone={tone(hovered)} use="hover" />}
      {selected !== null && !follow && <FollowLabel id={selected} name={name(selected)} tone="#EAF4FF" use="selected" />}
      {labels && !follow && selected !== ISS_ID && cat.indexOf(ISS_ID) >= 0 && <FollowLabel id={ISS_ID} name="ISS" tone="#EAF4FF" use="fixed" />}
      {labels && !follow && selected !== CSS_ID && cat.indexOf(CSS_ID) >= 0 && <FollowLabel id={CSS_ID} name="TIANGONG" tone="#EAF4FF" use="fixed" />}
    </>
  );
}
