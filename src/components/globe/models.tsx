"use client";

// Procedural spacecraft models, drawn for the selected object when the camera is close.
// Model frame: +X along the velocity vector, +Z away from the Earth (zenith), +Y = Z × X.
// Dimensions are in metres; the whole model is then scaled up so it can be seen at orbital distances.
import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useStore } from "@/state/store";
import { catalogRef } from "@/lib/catalog/catalog";
import { CSS_ID, ISS_ID } from "@/lib/catalog/schema";
import { inShadow, temeToScene } from "@/lib/orbit/frames";
import { selectedState, sunDirection, frame } from "./shared";

/** Scene size of the ISS model's 109 m truss. Enlargement = this / (109 m / 6371 km). */
export const ISS_SPAN = 0.0013;
export const ISS_ENLARGEMENT = Math.round((ISS_SPAN * 6_371_000) / 109);

const mat = {
  module: new THREE.MeshStandardMaterial({ color: "#d9dde3", roughness: 0.55, metalness: 0.15 }),
  moduleWarm: new THREE.MeshStandardMaterial({ color: "#e8dcc4", roughness: 0.6, metalness: 0.1 }),
  truss: new THREE.MeshStandardMaterial({ color: "#9aa3ad", roughness: 0.45, metalness: 0.6 }),
  array: new THREE.MeshStandardMaterial({ color: "#1d2a52", roughness: 0.3, metalness: 0.55, emissive: "#0a1430", emissiveIntensity: 0.4, side: THREE.DoubleSide }),
  arrayGold: new THREE.MeshStandardMaterial({ color: "#b8893a", roughness: 0.35, metalness: 0.8, side: THREE.DoubleSide }),
  radiator: new THREE.MeshStandardMaterial({ color: "#f4f6f8", roughness: 0.8, metalness: 0.0, side: THREE.DoubleSide }),
  foil: new THREE.MeshStandardMaterial({ color: "#c9a14a", roughness: 0.25, metalness: 0.9 }),
  dark: new THREE.MeshStandardMaterial({ color: "#2b2f36", roughness: 0.6, metalness: 0.4 }),
  stage: new THREE.MeshStandardMaterial({ color: "#e6e2da", roughness: 0.7, metalness: 0.2 }),
  debris: new THREE.MeshStandardMaterial({ color: "#8d8577", roughness: 0.85, metalness: 0.5, flatShading: true }),
};

function Cyl({ r, l, pos, axis = "x", m = mat.module }: { r: number; l: number; pos: [number, number, number]; axis?: "x" | "y" | "z"; m?: THREE.Material }) {
  const rot: [number, number, number] = axis === "x" ? [0, 0, Math.PI / 2] : axis === "z" ? [Math.PI / 2, 0, 0] : [0, 0, 0];
  return (
    <mesh position={pos} rotation={rot} material={m}>
      <cylinderGeometry args={[r, r, l, 24]} />
    </mesh>
  );
}

function Box({ s, pos, m, rot }: { s: [number, number, number]; pos: [number, number, number]; m: THREE.Material; rot?: [number, number, number] }) {
  return (
    <mesh position={pos} rotation={rot} material={m}>
      <boxGeometry args={s} />
    </mesh>
  );
}

/** One US solar array wing pair at truss position y, turned by the beta gimbal angle. */
function SolarWingPair({ y, gimbal }: { y: number; gimbal: React.RefObject<THREE.Group[]> }) {
  return (
    <group
      position={[0, y, 0]}
      ref={(g) => {
        if (g && gimbal.current && !gimbal.current.includes(g)) gimbal.current.push(g);
      }}
    >
      {[1, -1].map((s) => (
        <group key={s}>
          {/* Two blankets either side of a mast, 35 m long, 4.6 m wide each */}
          <Box s={[4.6, 0.12, 33]} pos={[-2.9, 0, s * 18.5]} m={mat.array} />
          <Box s={[4.6, 0.12, 33]} pos={[2.9, 0, s * 18.5]} m={mat.array} />
          <Box s={[0.35, 0.35, 35]} pos={[0, 0, s * 18]} m={mat.arrayGold} />
          <Box s={[10.6, 0.5, 0.6]} pos={[0, 0, s * 1.6]} m={mat.arrayGold} />
        </group>
      ))}
    </group>
  );
}

/** International Space Station, simplified: integrated truss, eight solar array wings that track
 *  the Sun, radiators, the US, European, Japanese and Russian pressurised modules. */
function IssModel({ sunLocal }: { sunLocal: React.RefObject<THREE.Vector3> }) {
  const gimbals = useRef<THREE.Group[]>([]);
  useFrame(() => {
    // Beta gimbals rotate each wing pair about the truss (Y) axis to face the Sun.
    const s = sunLocal.current;
    if (!s) return;
    const ang = Math.atan2(s.x, s.z);
    for (const g of gimbals.current) g.rotation.y = ang;
  });
  return (
    <group>
      {/* Integrated truss */}
      <Box s={[4.5, 96, 4.5]} pos={[0, 0, 4]} m={mat.truss} />
      <Box s={[3.2, 12, 3.2]} pos={[0, 52, 4]} m={mat.truss} />
      <Box s={[3.2, 12, 3.2]} pos={[0, -52, 4]} m={mat.truss} />
      {[33, 48, -33, -48].map((y) => (
        <SolarWingPair key={y} y={y} gimbal={gimbals} />
      ))}
      {/* Thermal radiators off S1/P1, edge-on to the Sun */}
      {[12, -12].map((y) => (
        <group key={y} position={[0, y, 4]}>
          {[0, 1, 2].map((k) => (
            <Box key={k} s={[10.5, 0.15, 3.2]} pos={[-7 - k * 0.1, 0, -3 - k * 3.4]} m={mat.radiator} />
          ))}
        </group>
      ))}
      {/* US segment along the velocity vector */}
      <Cyl r={2.2} l={7.2} pos={[18, 0, 0]} />
      <Cyl r={2.1} l={8.5} pos={[9.5, 0, 0]} />
      <Cyl r={2.2} l={5.5} pos={[2.5, 0, 0]} />
      {/* Columbus (starboard) and Kibo (port) off Harmony */}
      <Cyl r={2.2} l={6.9} pos={[18, 5.5, 0]} axis="y" m={mat.moduleWarm} />
      <Cyl r={2.2} l={11.2} pos={[18, -7.5, 0]} axis="y" />
      <Box s={[5, 5.5, 3.8]} pos={[18, -15.5, 0]} m={mat.module} />
      {/* Cupola and Tranquility under Unity */}
      <Cyl r={2.2} l={6.7} pos={[2.5, 0, -5.5]} axis="z" />
      {/* Russian segment aft */}
      <Cyl r={2.05} l={12.6} pos={[-9, 0, 0]} m={mat.moduleWarm} />
      <Cyl r={2.1} l={13.1} pos={[-21.5, 0, 0]} />
      <Cyl r={1.3} l={3} pos={[-29.5, 0, 0]} />
      <Cyl r={2.0} l={13.0} pos={[-14, 0, -6]} axis="z" m={mat.moduleWarm} />
      {[1, -1].map((s) => (
        <group key={s}>
          <Box s={[2.5, 13, 0.1]} pos={[-23, s * 8.6, 0]} m={mat.array} />
          <Box s={[2.5, 10, 0.1]} pos={[-8, s * 7.4, 0]} m={mat.array} />
        </group>
      ))}
      {/* Visiting vehicle silhouettes at the forward port */}
      <Cyl r={2} l={4.5} pos={[23.5, 0, 0]} m={mat.module} />
      <mesh position={[26.2, 0, 0]} rotation={[0, 0, -Math.PI / 2]} material={mat.dark}>
        <coneGeometry args={[1.9, 1.5, 24]} />
      </mesh>
    </group>
  );
}

/** China's Tiangong: Tianhe core along the velocity vector, Wentian and Mengtian either side. */
function TiangongModel() {
  return (
    <group>
      <Cyl r={2.1} l={16.6} pos={[-4, 0, 0]} m={mat.moduleWarm} />
      <mesh position={[5.2, 0, 0]} material={mat.module}>
        <sphereGeometry args={[2.4, 24, 16]} />
      </mesh>
      <Cyl r={2.1} l={17.9} pos={[5.2, 11.4, 0]} axis="y" />
      <Cyl r={2.1} l={17.9} pos={[5.2, -11.4, 0]} axis="y" />
      {[1, -1].map((s) => (
        <group key={s}>
          <Box s={[4.2, 0.12, 27]} pos={[5.2, s * 18, 15]} m={mat.array} />
          <Box s={[4.2, 0.12, 27]} pos={[5.2, s * 18, -15]} m={mat.array} />
          <Box s={[2.2, 9, 0.1]} pos={[-8, s * 6.5, 0]} m={mat.array} />
        </group>
      ))}
    </group>
  );
}

function GenericSatellite({ tint, dish }: { tint: string; dish: boolean }) {
  const body = useMemo(() => new THREE.MeshStandardMaterial({ color: tint, roughness: 0.4, metalness: 0.6, emissive: tint, emissiveIntensity: 0.05 }), [tint]);
  return (
    <group>
      <Box s={[3, 3, 3.6]} pos={[0, 0, 0]} m={mat.foil} />
      <Box s={[3.05, 3.05, 0.4]} pos={[0, 0, 1.6]} m={body} />
      {[1, -1].map((s) => (
        <group key={s}>
          <Box s={[0.15, 1.6, 0.15]} pos={[0, s * 2.3, 0]} m={mat.truss} />
          <Box s={[2.6, 9, 0.08]} pos={[0, s * 7.6, 0]} m={mat.array} />
        </group>
      ))}
      {dish && (
        <mesh position={[0, 0, -2.6]} rotation={[-Math.PI / 2, 0, 0]} material={mat.radiator}>
          <sphereGeometry args={[1.8, 24, 12, 0, Math.PI * 2, 0, 0.9]} />
        </mesh>
      )}
    </group>
  );
}

function RocketBody() {
  return (
    <group rotation={[0, 0, Math.PI / 2]}>
      <Cyl r={1.7} l={9} pos={[0, 0, 0]} axis="y" m={mat.stage} />
      <Cyl r={1.72} l={0.5} pos={[0, 3.5, 0]} axis="y" m={mat.dark} />
      <mesh position={[0, -5.6, 0]} material={mat.dark}>
        <cylinderGeometry args={[0.6, 1.3, 2.2, 20, 1, true]} />
      </mesh>
    </group>
  );
}

function Debris() {
  const geo = useMemo(() => {
    const g = new THREE.IcosahedronGeometry(1.2, 0);
    const p = g.attributes.position;
    // Deterministic irregular shard.
    for (let k = 0; k < p.count; k++) p.setXYZ(k, p.getX(k) * (0.6 + ((k * 37) % 7) / 9), p.getY(k) * (0.3 + ((k * 13) % 5) / 10), p.getZ(k) * (0.9 + ((k * 7) % 3) / 4));
    g.computeVertexNormals();
    return g;
  }, []);
  return <mesh geometry={geo} material={mat.debris} />;
}

const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();
const M = new THREE.Matrix4();

/** The model for the selected object, oriented in its local orbital frame and lit by the real Sun. */
export function SelectedModel() {
  const selected = useStore((s) => s.selected);
  const colors = useStore((s) => s.colors);
  const group = useRef<THREE.Group>(null);
  const tumble = useRef<THREE.Group>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  const earthshine = useRef<THREE.DirectionalLight>(null);
  const sunLocal = useRef(new THREE.Vector3(0, 0, 1));
  const lit = useRef(1);
  const camera = useThree((s) => s.camera);
  const cat = catalogRef.current;
  const i = cat && selected !== null ? cat.indexOf(selected) : -1;
  const kind = i < 0 ? null : selected === ISS_ID ? "iss" : selected === CSS_ID ? "css" : (["station", "visiting", "comms", "navigation", "weather", "earthobs", "science", "payload", "inactive", "rocket", "debris", "unknown"] as const)[cat!.cols.cat[i]];
  const span = kind === "iss" ? ISS_SPAN : kind === "css" ? ISS_SPAN * 0.7 : kind === "debris" || kind === "unknown" ? 0.00018 : kind === "rocket" ? 0.0004 : 0.0006;
  const realSpan = kind === "iss" ? 109 : kind === "css" ? 55 : kind === "debris" ? 2.4 : kind === "rocket" ? 11 : 20;
  const scale = span / realSpan;

  useFrame((_, dt) => {
    const g = group.current;
    const s = selectedState.current;
    if (!g) return;
    if (!s) {
      g.visible = false;
      return;
    }
    g.position.set(...s.scene);
    const dist = camera.position.distanceTo(g.position);
    g.visible = dist < 0.9;
    if (!g.visible) return;
    Z.set(...s.scene).normalize();
    X.set(...temeToScene(...s.v)).normalize();
    // Remove any radial component so X is the horizontal velocity direction.
    X.addScaledVector(Z, -X.dot(Z)).normalize();
    Y.crossVectors(Z, X);
    M.makeBasis(X, Y, Z);
    g.quaternion.setFromRotationMatrix(M);
    // Sun direction in the model frame, for the solar arrays.
    sunLocal.current.copy(sunDirection).applyQuaternion(g.quaternion.clone().invert());
    // Earth's shadow: the Sun light fades out in eclipse.
    const dark = inShadow(s.r, [sunDirection.x * 1.496e8, -sunDirection.z * 1.496e8, sunDirection.y * 1.496e8]);
    lit.current += ((dark ? 0 : 1) - lit.current) * Math.min(1, dt * 3);
    if (sun.current) {
      sun.current.position.copy(g.position).addScaledVector(sunDirection, 1);
      sun.current.target.position.copy(g.position);
      sun.current.target.updateMatrixWorld();
      sun.current.intensity = 3.2 * lit.current;
    }
    if (earthshine.current) {
      earthshine.current.position.copy(g.position).addScaledVector(Z, -1);
      earthshine.current.target.position.copy(g.position);
      earthshine.current.target.updateMatrixWorld();
      // Earthshine is stronger over the day side.
      earthshine.current.intensity = 0.25 + 0.5 * Math.max(0, Z.dot(sunDirection));
    }
    if (tumble.current && (kind === "debris" || kind === "rocket" || kind === "inactive" || kind === "unknown")) {
      // Uncontrolled objects tumble (illustrative rate).
      tumble.current.rotation.x += dt * 0.35;
      tumble.current.rotation.z += dt * 0.21;
    }
    void frame;
  });

  if (!kind) return null;
  const tint = colors[cat!.cols.cat[i]];
  return (
    <>
      <directionalLight ref={sun} intensity={3} color="#fff6ea" />
      <directionalLight ref={earthshine} intensity={0.4} color="#6ea8ff" />
      <ambientLight intensity={0.08} />
      <group ref={group} visible={false}>
        <group scale={scale} ref={tumble}>
          {kind === "iss" ? (
            <IssModel sunLocal={sunLocal} />
          ) : kind === "css" ? (
            <TiangongModel />
          ) : kind === "rocket" ? (
            <RocketBody />
          ) : kind === "debris" || kind === "unknown" ? (
            <Debris />
          ) : (
            <GenericSatellite tint={tint} dish={kind === "comms" || kind === "station" || kind === "visiting"} />
          )}
        </group>
      </group>
    </>
  );
}
