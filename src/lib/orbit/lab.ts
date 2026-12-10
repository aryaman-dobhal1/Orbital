// The Orbital Simulation Lab: a hypothetical orbit from user-chosen elements, moved by two-body motion
// plus the secular J2 drift of the node and perigee. Entirely separate from real tracking.
import { J2, MU, RE, RE_SGP4 } from "./elements";
import { solveKepler } from "./kepler";
import { gmstAt, temeToScene, type V3 } from "./frames";

export type LabElements = { a: number; e: number; i: number; raan: number; argp: number; m0: number; epoch: number };

const D2R = Math.PI / 180;

export function labRates(el: LabElements) {
  const n = Math.sqrt(MU / el.a ** 3);
  const p = el.a * (1 - el.e * el.e);
  const k = n * J2 * (RE_SGP4 / p) ** 2;
  const ci = Math.cos(el.i * D2R);
  return { n, raanDot: -1.5 * k * ci, argpDot: 0.75 * k * (5 * ci * ci - 1) };
}

/** TEME position (km) at time t. */
export function labPosition(el: LabElements, t: number): V3 {
  const { n, raanDot, argpDot } = labRates(el);
  const dt = (t - el.epoch) / 1000;
  const O = el.raan * D2R + raanDot * dt;
  const w = el.argp * D2R + argpDot * dt;
  const i = el.i * D2R;
  const M = el.m0 * D2R + n * dt;
  const E = solveKepler(((M % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI), el.e);
  const x = el.a * (Math.cos(E) - el.e);
  const y = el.a * Math.sqrt(1 - el.e * el.e) * Math.sin(E);
  const cO = Math.cos(O), sO = Math.sin(O), cw = Math.cos(w), sw = Math.sin(w), ci = Math.cos(i), si = Math.sin(i);
  const P = [cO * cw - sO * sw * ci, sO * cw + cO * sw * ci, sw * si];
  const Q = [-cO * sw - sO * cw * ci, -sO * sw + cO * cw * ci, cw * si];
  return [x * P[0] + y * Q[0], x * P[1] + y * Q[1], x * P[2] + y * Q[2]];
}

export function labScene(el: LabElements, t: number) {
  const r = labPosition(el, t);
  return temeToScene(...r);
}

/** Geocentric latitude/longitude of the sub-satellite point. */
export function labGround(el: LabElements, t: number) {
  const r = labPosition(el, t);
  const g = gmstAt(t);
  const x = r[0] * Math.cos(g) + r[1] * Math.sin(g);
  const y = -r[0] * Math.sin(g) + r[1] * Math.cos(g);
  const rl = Math.hypot(...r);
  let lon = Math.atan2(y, x) / D2R;
  if (lon > 180) lon -= 360;
  return { lat: Math.asin(r[2] / rl) / D2R, lon, alt: rl - RE };
}

export function labSummary(el: LabElements) {
  const { n, raanDot, argpDot } = labRates(el);
  return {
    period: (2 * Math.PI) / n / 60,
    perigee: el.a * (1 - el.e) - RE,
    apogee: el.a * (1 + el.e) - RE,
    raanDotDeg: (raanDot * 86400) / D2R,
    argpDotDeg: (argpDot * 86400) / D2R,
    vPerigee: Math.sqrt(MU * (2 / (el.a * (1 - el.e)) - 1 / el.a)),
    vApogee: Math.sqrt(MU * (2 / (el.a * (1 + el.e)) - 1 / el.a)),
  };
}
