// Quantities derived from mean orbital elements, and orbital regime classification.
// SGP4 mean elements are not osculating elements, so apogee and perigee derived here are mean values,
// the same convention CelesTrak's SATCAT uses.

/** Earth's gravitational parameter, km³/s² (WGS-72, as used by SGP4). */
export const MU = 398600.8;
/** WGS-72 equatorial radius, km (SGP4's Earth). */
export const RE_SGP4 = 6378.135;
/** WGS-84 equatorial radius, km, used for altitudes reported to people. */
export const RE = 6378.137;
/** Mean Earth radius: one scene unit. */
export const R_SCENE = 6371;
/** Earth's J2 zonal harmonic. */
export const J2 = 1.08262668e-3;
/** Sidereal day in minutes. */
export const SIDEREAL_DAY_MIN = 1436.0682;

/** Semi-major axis in km from mean motion in revolutions per day. */
export function semiMajorAxis(mmRevPerDay: number) {
  const n = (mmRevPerDay * 2 * Math.PI) / 86400;
  return Math.cbrt(MU / (n * n));
}

export type Derived = {
  /** Semi-major axis, km. */
  a: number;
  /** Mean perigee and apogee altitude above the equatorial radius, km. */
  perigee: number;
  apogee: number;
  /** Orbital period, minutes. */
  period: number;
  regime: Regime;
  sso: boolean;
  polar: boolean;
};

export type Regime = "LEO" | "MEO" | "GEO" | "HEO" | "BEYOND";

export function derive(mm: number, ecc: number, inc: number): Derived {
  const a = semiMajorAxis(mm);
  const perigee = a * (1 - ecc) - RE;
  const apogee = a * (1 + ecc) - RE;
  const period = 1440 / mm;
  return { a, perigee, apogee, period, regime: regimeOf(perigee, apogee, ecc, period), sso: isSunSynchronous(a, ecc, inc), polar: Math.abs(inc - 90) <= 10 };
}

/**
 * Regime boundaries follow common usage (ESA's Space Environment Report uses similar bands):
 * LEO apogee below 2,000 km; GEO near one sidereal day and nearly circular; HEO markedly eccentric
 * (Molniya, Tundra, transfer orbits); MEO the circular orbits between; BEYOND, circular orbits above
 * the geosynchronous ring (graveyard orbits, high-Earth science missions).
 */
export function regimeOf(perigee: number, apogee: number, ecc: number, period: number): Regime {
  if (apogee < 2000) return "LEO";
  if (Math.abs(period - SIDEREAL_DAY_MIN) < 30 && ecc < 0.025) return "GEO";
  if (ecc > 0.25) return "HEO";
  if (perigee > 35786 + 200) return "BEYOND";
  return "MEO";
}

/**
 * Inclination at which J2 precession of the node matches the Sun's apparent motion (0.9856°/day),
 * for a near-circular orbit of semi-major axis a: cos i = −(a / 12352 km)^3.5.
 */
export function ssoInclination(a: number) {
  const c = -Math.pow(a / 12352, 3.5);
  return c < -1 ? NaN : (Math.acos(c) * 180) / Math.PI;
}

export function isSunSynchronous(a: number, ecc: number, inc: number) {
  if (ecc > 0.05 || a - RE > 6000) return false;
  const want = ssoInclination(a);
  return Number.isFinite(want) && Math.abs(inc - want) < 1.2;
}

/** Nodal precession from J2, degrees per day (negative = westward). */
export function nodalPrecession(a: number, ecc: number, inc: number) {
  const n = Math.sqrt(MU / a ** 3);
  const p = a * (1 - ecc * ecc);
  const rate = -1.5 * n * J2 * (RE_SGP4 / p) ** 2 * Math.cos((inc * Math.PI) / 180);
  return (rate * 86400 * 180) / Math.PI;
}

/** Circular orbital speed at radius r (km), km/s. */
export const circularSpeed = (r: number) => Math.sqrt(MU / r);

/** Vis-viva speed at radius r on an orbit of semi-major axis a, km/s. */
export const visViva = (r: number, a: number) => Math.sqrt(MU * (2 / r - 1 / a));

/** Period in minutes for a semi-major axis in km. */
export const periodOf = (a: number) => (2 * Math.PI * Math.sqrt(a ** 3 / MU)) / 60;
