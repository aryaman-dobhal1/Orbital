// Two-body (Keplerian) motion, used only to draw the whole population between SGP4 refreshes.
//
// The orbit worker runs SGP4 for every object at a reference time t₀, turns each position and velocity
// into an osculating ellipse, and the GPU moves every object along its ellipse for t − t₀. Because the
// ellipse is fitted to SGP4's exact state at t₀, the error is zero at t₀ and grows slowly (J2 and drag
// are ignored in between): of order kilometres over the few minutes of simulated time between refreshes,
// which is below a pixel at globe scale. The selected object's telemetry always comes from SGP4 itself.
//
// Packed layout per object, 9 floats, all in scene units (1 = 6371 km) and seconds:
//   [Pa.x, Pa.y, Pa.z, Qb.x, Qb.y, Qb.z, e, n, M0]
// where P and Q are the perifocal unit vectors, a the semi-major axis, b = a·√(1−e²), n the mean motion
// (rad/s) and M0 the mean anomaly at t₀. n = 0 marks an object SGP4 could not propagate.
import { MU, R_SCENE } from "./elements";

export const STRIDE = 9;

/** Fills out[o..o+9] from a TEME state (km, km/s). Returns false for unbound or degenerate states. */
export function packState(r: [number, number, number], v: [number, number, number], out: Float32Array, o: number): boolean {
  const rl = Math.hypot(r[0], r[1], r[2]);
  const v2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
  const a = 1 / (2 / rl - v2 / MU);
  if (!(a > 0) || !Number.isFinite(a)) return fail(out, o);
  const h = [r[1] * v[2] - r[2] * v[1], r[2] * v[0] - r[0] * v[2], r[0] * v[1] - r[1] * v[0]];
  const hl = Math.hypot(h[0], h[1], h[2]);
  if (hl === 0) return fail(out, o);
  // Eccentricity vector: (v × h)/μ − r/|r|
  const vxh = [v[1] * h[2] - v[2] * h[1], v[2] * h[0] - v[0] * h[2], v[0] * h[1] - v[1] * h[0]];
  const ev = [vxh[0] / MU - r[0] / rl, vxh[1] / MU - r[1] / rl, vxh[2] / MU - r[2] / rl];
  let e = Math.hypot(ev[0], ev[1], ev[2]);
  if (e >= 0.999) return fail(out, o);
  const W = [h[0] / hl, h[1] / hl, h[2] / hl];
  let P: number[];
  if (e < 1e-9) {
    // Circular: measure anomaly from the current position.
    P = [r[0] / rl, r[1] / rl, r[2] / rl];
    e = 0;
  } else P = [ev[0] / e, ev[1] / e, ev[2] / e];
  const Q = [W[1] * P[2] - W[2] * P[1], W[2] * P[0] - W[0] * P[2], W[0] * P[1] - W[1] * P[0]];
  const nu = Math.atan2(r[0] * Q[0] + r[1] * Q[1] + r[2] * Q[2], r[0] * P[0] + r[1] * P[1] + r[2] * P[2]);
  const E = Math.atan2(Math.sqrt(1 - e * e) * Math.sin(nu), e + Math.cos(nu));
  const M = E - e * Math.sin(E);
  const n = Math.sqrt(MU / (a * a * a));
  const as = a / R_SCENE;
  const bs = as * Math.sqrt(1 - e * e);
  // TEME → scene axes: (x, y, z) → (x, z, −y)
  out[o] = P[0] * as;
  out[o + 1] = P[2] * as;
  out[o + 2] = -P[1] * as;
  out[o + 3] = Q[0] * bs;
  out[o + 4] = Q[2] * bs;
  out[o + 5] = -Q[1] * bs;
  out[o + 6] = e;
  out[o + 7] = n;
  out[o + 8] = M;
  return true;
}

function fail(out: Float32Array, o: number) {
  out.fill(0, o, o + STRIDE);
  return false;
}

export function solveKepler(M: number, e: number) {
  let E = e > 0.8 ? Math.PI : M;
  for (let i = 0; i < 12; i++) {
    const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= d;
    if (Math.abs(d) < 1e-10) break;
  }
  return E;
}

/** Scene position of packed object i at dt seconds after the pack's reference time (CPU twin of the GLSL). */
export function packedPosition(buf: Float32Array, i: number, dt: number, out: [number, number, number] = [0, 0, 0]) {
  const o = i * STRIDE;
  const n = buf[o + 7];
  if (n === 0) return null;
  const e = buf[o + 6];
  const M = (((buf[o + 8] + n * dt) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const E = solveKepler(M, e);
  const c = Math.cos(E) - e;
  const s = Math.sin(E);
  out[0] = buf[o] * c + buf[o + 3] * s;
  out[1] = buf[o + 1] * c + buf[o + 4] * s;
  out[2] = buf[o + 2] * c + buf[o + 5] * s;
  return out;
}

/** GLSL twin of packedPosition. Attributes aPa, aQb, aEnm = (e, n, M0); uniform dt in seconds. */
export const GLSL_KEPLER = /* glsl */ `
vec3 keplerPosition(vec3 Pa, vec3 Qb, vec3 enm, float dt) {
  float e = enm.x;
  float M = mod(enm.z + enm.y * dt, 6.28318530718);
  float E = e > 0.8 ? 3.14159265 : M;
  for (int i = 0; i < 10; i++) {
    E -= (E - e * sin(E) - M) / (1.0 - e * cos(E));
  }
  return Pa * (cos(E) - e) + Qb * sin(E);
}`;
