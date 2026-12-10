// Geographic helpers. Scene units: Earth radius = 1. The mapping matches three.js
// SphereGeometry UVs, so an equirectangular texture lines up with these positions:
// longitude 0 on +x, north on +y, east toward -z.

export const EARTH_RADIUS_KM = 6371;
const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

export type Vec3 = [number, number, number];

export function toVec(lat: number, lon: number, r = 1): Vec3 {
  const phi = (lon + 180) * D2R;
  const th = lat * D2R;
  return [-Math.cos(phi) * Math.cos(th) * r, Math.sin(th) * r, Math.sin(phi) * Math.cos(th) * r];
}

export function toLatLon(x: number, y: number, z: number): { lat: number; lon: number } {
  const r = Math.hypot(x, y, z) || 1;
  const lat = Math.asin(Math.max(-1, Math.min(1, y / r))) * R2D;
  let lon = Math.atan2(z, -x) * R2D - 180;
  if (lon < -180) lon += 360;
  return { lat, lon };
}

/** GLSL version of toVec, kept in sync with the TypeScript one. */
export const GLSL_TO_VEC = /* glsl */ `
vec3 toVec(float lat, float lon) {
  float phi = radians(lon + 180.0);
  float th = radians(lat);
  return vec3(-cos(phi) * cos(th), sin(th), sin(phi) * cos(th));
}`;

/** Great-circle distance in km (haversine). */
export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const dLat = (lat2 - lat1) * D2R;
  const dLon = (lon2 - lon1) * D2R;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * D2R) * Math.cos(lat2 * D2R) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Unit vectors pointing east and north at a surface point. */
export function localFrame(lat: number, lon: number) {
  const p = toVec(lat, lon);
  const n = toVec(lat + 0.01, lon);
  const north = norm(sub(n, p));
  const east = norm(cross(north, p));
  return { p, north, east };
}

/** Normal of the plane through Earth's centre that contains the great circle through (lat, lon) heading `azimuth` degrees from north. */
export function sectionPlaneNormal(lat: number, lon: number, azimuth: number): Vec3 {
  const { p, north, east } = localFrame(lat, lon);
  const a = azimuth * D2R;
  const t: Vec3 = [east[0] * Math.sin(a) + north[0] * Math.cos(a), east[1] * Math.sin(a) + north[1] * Math.cos(a), east[2] * Math.sin(a) + north[2] * Math.cos(a)];
  return norm(cross(p, t));
}

export function formatLatLon(lat: number, lon: number, digits = 2) {
  const ns = lat >= 0 ? "N" : "S";
  const ew = lon >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(digits)}° ${ns}, ${Math.abs(lon).toFixed(digits)}° ${ew}`;
}

/** Parses "38.3, 142.4", "38.3N 142.4E" or "-33.5 -70.6". */
export function parseCoordinates(text: string): { lat: number; lon: number } | null {
  const m = text.trim().match(/^(-?\d+(?:\.\d+)?)\s*°?\s*([NS])?[\s,]+(-?\d+(?:\.\d+)?)\s*°?\s*([EW])?$/i);
  if (!m) return null;
  let lat = Number(m[1]);
  let lon = Number(m[3]);
  if (m[2]?.toUpperCase() === "S") lat = -Math.abs(lat);
  if (m[4]?.toUpperCase() === "W") lon = -Math.abs(lon);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
