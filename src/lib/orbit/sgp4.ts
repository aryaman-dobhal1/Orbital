// SGP4 propagation via satellite.js, plus the geodetic conversions the UI reports.
import { json2satrec, propagate, eciToGeodetic, eciToEcf, ecfToLookAngles, gstime, type SatRec } from "@/lib/orbit/satellite";
import { temeToScene, type V3 } from "./frames";

export type { SatRec };

export type ElementFields = {
  id: number;
  name: string;
  cospar: string;
  epoch: number;
  mm: number;
  ecc: number;
  inc: number;
  raan: number;
  argp: number;
  ma: number;
  bstar: number;
  ndot: number;
  nddot: number;
  rev: number;
};

/** Builds an SGP4 record from OMM mean elements (CelesTrak GP fields). */
export function satrecOf(e: ElementFields): SatRec | null {
  try {
    const s = json2satrec({
      OBJECT_NAME: e.name,
      OBJECT_ID: e.cospar,
      EPOCH: new Date(e.epoch).toISOString().replace("Z", ""),
      MEAN_MOTION: e.mm,
      ECCENTRICITY: e.ecc,
      INCLINATION: e.inc,
      RA_OF_ASC_NODE: e.raan,
      ARG_OF_PERICENTER: e.argp,
      MEAN_ANOMALY: e.ma,
      NORAD_CAT_ID: e.id,
      ELEMENT_SET_NO: 999,
      REV_AT_EPOCH: e.rev,
      BSTAR: e.bstar,
      MEAN_MOTION_DOT: e.ndot,
      MEAN_MOTION_DDOT: e.nddot,
    });
    return s.error ? null : s;
  } catch {
    return null;
  }
}

export type State = {
  /** TEME position (km) and velocity (km/s). */
  r: V3;
  v: V3;
  /** Scene position (Earth radii, TEME axes swapped to y-up). */
  scene: V3;
  /** Geodetic latitude and longitude (degrees) and height above the WGS-84 ellipsoid (km). */
  lat: number;
  lon: number;
  alt: number;
  /** Inertial speed, km/s. */
  speed: number;
  /** Distance from Earth's centre, km. */
  radius: number;
  gmst: number;
};

const R2D = 180 / Math.PI;

export function stateAt(satrec: SatRec, ms: number): State | null {
  const date = new Date(ms);
  let pv;
  try {
    pv = propagate(satrec, date);
  } catch {
    return null;
  }
  if (!pv || !pv.position || !pv.velocity || satrec.error) return null;
  const p = pv.position;
  const v = pv.velocity;
  if (!Number.isFinite(p.x)) return null;
  const g = gstime(date);
  const geo = eciToGeodetic(p, g);
  let lon = geo.longitude * R2D;
  if (lon > 180) lon -= 360;
  if (lon < -180) lon += 360;
  return {
    r: [p.x, p.y, p.z],
    v: [v.x, v.y, v.z],
    scene: temeToScene(p.x, p.y, p.z),
    lat: geo.latitude * R2D,
    lon,
    alt: geo.height,
    speed: Math.hypot(v.x, v.y, v.z),
    radius: Math.hypot(p.x, p.y, p.z),
    gmst: g,
  };
}

export type Observer = { lat: number; lon: number; /** metres */ elevation: number };

/** Azimuth (degrees from north), elevation (degrees) and range (km) of a TEME position seen by an observer. */
export function lookAngles(obs: Observer, rTeme: V3, gmst: number) {
  const ecf = eciToEcf({ x: rTeme[0], y: rTeme[1], z: rTeme[2] }, gmst);
  const la = ecfToLookAngles({ latitude: obs.lat / R2D, longitude: obs.lon / R2D, height: obs.elevation / 1000 }, ecf);
  let az = la.azimuth * R2D;
  if (az < 0) az += 360;
  return { az, el: la.elevation * R2D, range: la.rangeSat };
}

export type TrackPoint = { t: number; scene: V3; lat: number; lon: number; alt: number };

/** Samples SGP4 between t0 and t1 (ms). Points SGP4 cannot produce are skipped. */
export function sampleTrack(satrec: SatRec, t0: number, t1: number, steps: number): TrackPoint[] {
  const out: TrackPoint[] = [];
  for (let k = 0; k <= steps; k++) {
    const t = t0 + ((t1 - t0) * k) / steps;
    const s = stateAt(satrec, t);
    if (s) out.push({ t, scene: s.scene, lat: s.lat, lon: s.lon, alt: s.alt });
  }
  return out;
}

/** Days between the element epoch and a time. */
export const elementAgeDays = (epochMs: number, atMs: number) => (atMs - epochMs) / 86_400_000;

/**
 * Plain-language reliability of an SGP4 prediction from its element age. Typical LEO errors grow
 * from about 1 km at epoch by a few km per day (Vallado et al., AIAA 2006-6753); drag-dominated
 * objects degrade faster.
 */
export function freshness(ageDays: number): { level: "fresh" | "aging" | "stale" | "unreliable"; label: string } {
  const a = Math.abs(ageDays);
  if (a < 1.5) return { level: "fresh", label: "Fresh elements" };
  if (a < 5) return { level: "aging", label: "Aging elements" };
  if (a < 20) return { level: "stale", label: "Stale elements" };
  return { level: "unreliable", label: "Prediction unreliable" };
}

/** Next northbound equator crossing (ascending node) after t, ms; revolutions are counted from it. */
export function nextAscendingNode(satrec: SatRec, t: number, periodMin: number): number | null {
  const step = Math.max(5_000, (periodMin * 60_000) / 180);
  let prev = stateAt(satrec, t);
  if (!prev) return null;
  for (let k = 1; k <= 200; k++) {
    const tk = t + k * step;
    const cur = stateAt(satrec, tk);
    if (!cur) return null;
    if (prev.r[2] < 0 && cur.r[2] >= 0) {
      let lo = tk - step;
      let hi = tk;
      while (hi - lo > 500) {
        const mid = (lo + hi) / 2;
        const s = stateAt(satrec, mid);
        if (!s) return null;
        if (s.r[2] < 0) lo = mid;
        else hi = mid;
      }
      return (lo + hi) / 2;
    }
    prev = cur;
  }
  return null;
}
