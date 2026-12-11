// Reference frames.
//
// SGP4 produces positions in TEME (True Equator, Mean Equinox), a quasi-inertial frame with z through
// the north pole and x towards the mean vernal equinox. The 3D scene is drawn in TEME too, so orbits
// are fixed ellipses and the Earth turns beneath them:
//
//   scene (x, y, z) = TEME (x, z, −y) / 6371 km        (three.js is y-up)
//
// The Earth mesh is rotated about the scene's y axis by the Greenwich sidereal angle (GMST), so a point
// fixed on the ground at ECEF (x, y, z) sits at Ry(GMST)·(x, z, −y). The equirectangular textures are
// laid out so that the mesh's local frame matches ECEF under the same axis swap: see geo.ts.
//
// Treating TEME as ECI (ignoring the small equation-of-equinoxes term and polar motion) introduces
// errors of tens of metres, far below what the visualisation can show.
import { gstime, sunPos, jday } from "@/lib/orbit/satellite";
import { R_SCENE } from "./elements";

export type V3 = [number, number, number];

export const temeToScene = (x: number, y: number, z: number): V3 => [x / R_SCENE, z / R_SCENE, -y / R_SCENE];
export const sceneToTeme = (x: number, y: number, z: number): V3 => [x * R_SCENE, -z * R_SCENE, y * R_SCENE];

/** Greenwich mean sidereal angle (radians) at a UTC time in ms. */
export const gmstAt = (ms: number) => gstime(new Date(ms));

/** Unit vector from Earth towards the Sun in scene coordinates. */
export function sunDirScene(ms: number): V3 {
  const { rsun } = sunPos(jday(new Date(ms)));
  const l = Math.hypot(rsun.x, rsun.y, rsun.z);
  return [rsun.x / l, rsun.z / l, -rsun.y / l];
}

/** Sun position in TEME, km. */
export function sunTemeKm(ms: number): V3 {
  const { rsun } = sunPos(jday(new Date(ms)));
  const AU = 149597870.7;
  return [rsun.x * AU, rsun.y * AU, rsun.z * AU];
}

/** Rotate an Earth-fixed scene vector into the inertial scene at sidereal angle g. */
export function earthToScene(v: V3, g: number): V3 {
  const c = Math.cos(g);
  const s = Math.sin(g);
  return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
}

/** Inverse of earthToScene. */
export function sceneToEarth(v: V3, g: number): V3 {
  return earthToScene(v, -g);
}

/**
 * Cylindrical Earth-shadow test (umbra only, adequate for "is it sunlit" at the scale of a pass list):
 * a satellite is dark when it is behind the Earth relative to the Sun and within one Earth radius of
 * the Earth–Sun line.
 */
export function inShadow(rTeme: V3, sunTeme: V3) {
  const sl = Math.hypot(...sunTeme);
  const su: V3 = [sunTeme[0] / sl, sunTeme[1] / sl, sunTeme[2] / sl];
  const along = rTeme[0] * su[0] + rTeme[1] * su[1] + rTeme[2] * su[2];
  if (along > 0) return false;
  const perp = Math.hypot(rTeme[0] - along * su[0], rTeme[1] - along * su[1], rTeme[2] - along * su[2]);
  return perp < 6378.137;
}
