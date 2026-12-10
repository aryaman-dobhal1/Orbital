import * as THREE from "three";
import type { State } from "@/lib/orbit/sgp4";

/** Values animated by the intro and the tours, read by the scene every frame. */
export const cinematic = {
  exposure: 1,
  /** 0–1: how much of the orbital population is drawn (the intro's "orbital reveal"). */
  reveal: 1,
  /** Set while a GSAP sequence owns the camera. */
  cameraLocked: false,
  /** Extra time to fade orbit rings in during the reveal. */
  rings: 1,
};

/** Per-frame simulation snapshot, written once at the start of each frame by FrameDriver. */
export const frame = {
  /** Simulated time, ms UTC. */
  t: Date.now(),
  /** Greenwich sidereal angle, radians. */
  gmst: 0,
  /** Seconds from the current two-body pack's reference time to t. */
  dt: 0,
  /** Real-time seconds since the page loaded (for animation). */
  clock: 0,
};

/** Direction towards the Sun, shared by every lit material. */
export const sunDirection = new THREE.Vector3(0.6, 0.35, 0.7).normalize();

/** The rotating Earth group (ground-fixed things are its children). */
export const earthGroup: { current: THREE.Group | null } = { current: null };

/** Exact SGP4 state of the selected object at frame.t (null when none or not propagatable). */
export const selectedState: { current: State | null; id: number | null } = { current: null, id: null };

/** Scene units per kilometre. */
export const KM = 1 / 6371;
