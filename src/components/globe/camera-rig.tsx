"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { CameraControls } from "@react-three/drei";
import type CameraControlsImpl from "camera-controls";
import * as THREE from "three";
import { useStore, type FollowMode } from "@/state/store";
import { toVec } from "@/lib/geo";
import { earthToScene, temeToScene } from "@/lib/orbit/frames";
import { stateAt } from "@/lib/orbit/sgp4";
import { catalogRef } from "@/lib/catalog/catalog";
import { cinematic, frame, selectedState } from "./shared";

/** The live CameraControls instance, for the intro and tours. */
export const cameraRef: { current: CameraControlsImpl | null } = { current: null };
/** Timestamp of the last user input on the canvas; tours stop when this changes. */
export const userInput = { at: 0 };
/** Zoom factor for scripted follow modes (mouse wheel). */
export const followZoom = { value: 1 };

export const HOME = { distance: 4.4, lat: 18, lon: 30 };

const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);

const FOLLOW_DISTANCE: Record<FollowMode, number> = { free: 0.009, chase: 0.0065, nadir: 0.014, horizon: 0.0055 };

const P = new THREE.Vector3();
const Vn = new THREE.Vector3();
const Rn = new THREE.Vector3();
const Side = new THREE.Vector3();
const camTo = new THREE.Vector3();
const tgtTo = new THREE.Vector3();
const camFrom = new THREE.Vector3();
const tgtFrom = new THREE.Vector3();
const tmp = new THREE.Vector3();

export function CameraRig({ reduced }: { reduced: boolean }) {
  const ref = useRef<CameraControlsImpl>(null);
  const flight = useStore((s) => s.flight);
  const follow = useStore((s) => s.follow);
  const selected = useStore((s) => s.selected);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const gl = useThree((s) => s.gl);
  const idleSince = useRef(0);
  const lastG = useRef<number | null>(null);
  const transition = useRef<{ start: number; dur: number } | null>(null);

  useEffect(() => {
    cameraRef.current = ref.current;
    const c = ref.current;
    if (!c) return;
    const onStart = () => {
      userInput.at = performance.now();
      idleSince.current = performance.now();
    };
    c.addEventListener("controlstart", onStart);
    return () => c.removeEventListener("controlstart", onStart);
  }, []);

  // Wheel zoom for scripted follow modes (CameraControls is disabled there).
  useEffect(() => {
    const el = gl.domElement;
    const onWheel = (e: WheelEvent) => {
      const f = useStore.getState().follow;
      if (!f || f === "free") return;
      e.preventDefault();
      followZoom.value = Math.min(60, Math.max(0.35, followZoom.value * Math.exp(e.deltaY * 0.0015)));
      userInput.at = performance.now();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [gl]);

  // Entering or leaving follow mode.
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    followZoom.value = 1;
    if (follow) {
      c.minDistance = 0.0006;
      c.maxDistance = 3;
      c.getPosition(camFrom);
      c.getTarget(tgtFrom);
      transition.current = { start: performance.now(), dur: reduced ? 0 : 2400 };
    } else {
      transition.current = null;
      c.enabled = true;
      c.camera.up.set(0, 1, 0);
      c.updateCameraUp();
      c.minDistance = 1.06;
      c.maxDistance = 40;
      c.getPosition(tmp);
      const d = Math.max(2.8, tmp.length());
      tmp.normalize().multiplyScalar(d);
      c.smoothTime = reduced ? 0 : 0.9;
      void c.setLookAt(tmp.x, tmp.y, tmp.z, 0, 0, 0, !reduced).then(() => (c.smoothTime = 0.35));
    }
  }, [follow, reduced, selected]);

  // Flights requested through the store.
  useEffect(() => {
    const c = ref.current;
    if (!c || !flight || cinematic.cameraLocked) return;
    if (useStore.getState().follow) return;
    c.smoothTime = reduced ? 0 : (flight.duration ?? 1.1);
    let pos: [number, number, number] | null = null;
    let target: [number, number, number] = [0, 0, 0];
    if (flight.kind === "home") {
      pos = earthToScene(toVec(HOME.lat, HOME.lon, flight.distance ?? HOME.distance), frame.gmst);
    } else if (flight.kind === "latlon") {
      pos = earthToScene(toVec(flight.lat, flight.lon, flight.distance), frame.gmst);
    } else if (flight.kind === "object") {
      const cat = catalogRef.current;
      const i = cat ? cat.indexOf(flight.id) : -1;
      const rec = i >= 0 ? cat!.satrec(i) : null;
      const s = rec ? stateAt(rec, frame.t) : null;
      if (s) {
        const r = Math.hypot(...s.scene);
        const d = flight.distance ?? Math.max(r * 1.55, r + 1.4, 2.6);
        // Look past the object at the Earth, a little off-axis so the object isn't dead centre.
        Rn.set(...s.scene).normalize();
        Vn.set(...temeToScene(...s.v)).normalize();
        tmp.copy(Rn).multiplyScalar(d).addScaledVector(Vn, -d * 0.18);
        pos = [tmp.x, tmp.y, tmp.z];
      }
    } else if (flight.kind === "view") {
      pos = flight.position;
      target = flight.target;
    }
    if (pos) {
      void c.setLookAt(pos[0], pos[1], pos[2], target[0], target[1], target[2], !reduced).then(() => {
        c.smoothTime = 0.35;
      });
    }
    idleSince.current = performance.now();
  }, [flight, reduced]);

  useFrame((_, dt) => {
    const c = ref.current;
    if (!c) return;
    const st = useStore.getState();
    const g = frame.gmst;
    const dg = lastG.current === null ? 0 : Math.atan2(Math.sin(g - lastG.current), Math.cos(g - lastG.current));
    lastG.current = g;

    if (!cinematic.cameraLocked && st.follow && selectedState.current && selectedState.id === st.selected) {
      const s = selectedState.current;
      P.set(...s.scene);
      Rn.copy(P).normalize();
      Vn.set(...temeToScene(...s.v)).normalize();
      Side.crossVectors(Vn, Rn).normalize();
      const D = FOLLOW_DISTANCE[st.follow] * followZoom.value;
      const tr = transition.current;
      const k = tr ? (tr.dur === 0 ? 1 : Math.min(1, (performance.now() - tr.start) / tr.dur)) : 1;
      if (st.follow === "free" && k >= 1) {
        // Rigid follow: the user orbits the object freely while it carries the camera along.
        c.enabled = true;
        c.getTarget(tmp);
        c.getPosition(camTo);
        camTo.add(P).sub(tmp);
        void c.setLookAt(camTo.x, camTo.y, camTo.z, P.x, P.y, P.z, false);
      } else {
        c.enabled = st.follow === "free" && k >= 1;
        if (st.follow === "chase" || st.follow === "free") {
          camTo.copy(P).addScaledVector(Vn, -D).addScaledVector(Rn, D * 0.32).addScaledVector(Side, D * 0.12);
          tgtTo.copy(P).addScaledVector(Vn, D * 0.25);
        } else if (st.follow === "nadir") {
          // High above, looking down past the object at the ground it is crossing.
          camTo.copy(P).addScaledVector(Rn, D).addScaledVector(Vn, -D * 0.15);
          tgtTo.copy(P).addScaledVector(Rn, -D * 0.4);
        } else {
          // Low and to the side, the Earth's limb on the horizon.
          camTo.copy(P).addScaledVector(Side, D).addScaledVector(Rn, -D * 0.12).addScaledVector(Vn, D * 0.3);
          tgtTo.copy(P).addScaledVector(Vn, D * 0.6).addScaledVector(Rn, D * 0.1);
        }
        if (k < 1) {
          const e = ease(k);
          camTo.lerpVectors(camFrom, camTo, e);
          tgtTo.lerpVectors(tgtFrom, tgtTo, e);
        }
        c.camera.up.copy(Rn);
        c.updateCameraUp();
        void c.setLookAt(camTo.x, camTo.y, camTo.z, tgtTo.x, tgtTo.y, tgtTo.z, false);
        if (k >= 1 && transition.current) transition.current = null;
      }
    } else if (!cinematic.cameraLocked) {
      // Earth-locked view: the camera turns with the planet, so the ground stays still.
      if (st.earthLock && dg) c.rotate(dg, 0, false);
      const d = c.distance;
      const kk = Math.min(1, Math.max(0.1, (d - 1) / 2.2));
      c.azimuthRotateSpeed = 0.55 * kk;
      c.polarRotateSpeed = 0.55 * kk;
      c.dollySpeed = 0.6;
      const idle = performance.now() - idleSince.current > 10_000 && performance.now() - userInput.at > 10_000;
      if (!reduced && idle && st.introDone && !st.earthLock && st.selected === null && st.mode !== "story") c.rotate(dt * 0.02, 0, false);
    }

    // Near plane follows how close the camera is to what it looks at.
    c.getTarget(tmp);
    const toTarget = camera.position.distanceTo(tmp);
    const toSurface = Math.max(0.0001, camera.position.length() - 1);
    const near = Math.min(0.05, Math.max(0.00002, Math.min(toTarget * 0.02, toSurface * 0.3)));
    if (Math.abs(camera.near - near) / near > 0.1) {
      camera.near = near;
      camera.updateProjectionMatrix();
    }
  });

  return <CameraControls ref={ref} makeDefault minDistance={1.06} maxDistance={40} smoothTime={0.35} draggingSmoothTime={0.12} dollyToCursor={false} />;
}
