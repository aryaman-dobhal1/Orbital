// Pass prediction for one satellite over one observer, from SGP4.
//
// A pass is any interval with the satellite above the observer's horizon (a geometric pass). Within it
// we mark the stretch where the satellite could be seen by eye: it is above 10° elevation, it is in
// sunlight (cylindrical Earth shadow), and the observer's sky is dark (Sun below −6°, civil twilight).
// That is a necessary condition for a naked-eye sighting, not a guarantee: weather, light pollution,
// the satellite's attitude and the accuracy of the elements all matter.
import { stateAt, lookAngles, type Observer, type SatRec } from "./sgp4";
import { inShadow, sunTemeKm, type V3 } from "./frames";

export type PassPoint = { t: number; az: number; el: number; sunlit: boolean; lat: number; lon: number };

export type Pass = {
  rise: number;
  set: number;
  max: number;
  riseAz: number;
  setAz: number;
  maxAz: number;
  maxEl: number;
  duration: number;
  /** Observer's Sun elevation at culmination, degrees. */
  sunEl: number;
  /** Visible window (sunlit satellite, dark sky, ≥ 10° up), if any. */
  visible: { start: number; end: number; maxEl: number } | null;
  kind: "visible" | "daylight" | "eclipsed" | "low";
  /** Az/el every ~10 s across the pass, for the sky plot and the ground track. */
  path: PassPoint[];
};

const MIN_VISIBLE_EL = 10;

function elevation(satrec: SatRec, obs: Observer, t: number) {
  const s = stateAt(satrec, t);
  if (!s) return null;
  return { ...lookAngles(obs, s.r, s.gmst), s };
}

function sunElevation(obs: Observer, t: number, gmst: number) {
  return lookAngles(obs, sunTemeKm(t), gmst).el;
}

/** Finds the time el crosses zero between t0 (state a) and t1, to 1 s. */
function bisect(satrec: SatRec, obs: Observer, t0: number, t1: number, rising: boolean) {
  let lo = t0;
  let hi = t1;
  while (hi - lo > 1000) {
    const mid = (lo + hi) / 2;
    const e = elevation(satrec, obs, mid)?.el ?? -90;
    if (e > 0 === rising) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

export function predictPasses(satrec: SatRec, obs: Observer, start: number, days: number, opts: { minMaxEl?: number; limit?: number } = {}): Pass[] {
  const minMaxEl = opts.minMaxEl ?? 0;
  const limit = opts.limit ?? 20;
  const periodMin = (2 * Math.PI) / satrec.no; // satrec.no is rad/min
  // Coarse step: short enough not to step over a low pass of a LEO satellite.
  const step = Math.max(10_000, Math.min(60_000, periodMin * 60_000 / 300));
  const end = start + days * 86_400_000;
  const passes: Pass[] = [];
  let prev = elevation(satrec, obs, start);
  if (!prev) return passes;
  let t = start;
  // If we start mid-pass, back up to its rise.
  if (prev.el > 0) {
    let b = start;
    while (b > start - 30 * 60_000) {
      b -= step;
      const e = elevation(satrec, obs, b);
      if (!e || e.el <= 0) break;
    }
    t = b;
    prev = elevation(satrec, obs, t);
    if (!prev) return passes;
  }
  while (t < end && passes.length < limit) {
    const tn = t + step;
    const cur = elevation(satrec, obs, tn);
    if (!cur) break;
    if (prev.el <= 0 && cur.el > 0) {
      const rise = bisect(satrec, obs, t, tn, true);
      // Walk to the set.
      let a = tn;
      let ea = cur;
      let guard = 0;
      while (ea.el > 0 && guard++ < 2000) {
        const nb = elevation(satrec, obs, a + step);
        if (!nb) break;
        if (nb.el <= 0) {
          const set = bisect(satrec, obs, a, a + step, false);
          const pass = describe(satrec, obs, rise, set);
          if (pass && pass.maxEl >= minMaxEl) passes.push(pass);
          a = set;
          break;
        }
        a += step;
        ea = nb;
      }
      t = a;
      prev = elevation(satrec, obs, t) ?? cur;
      continue;
    }
    t = tn;
    prev = cur;
  }
  return passes;
}

function describe(satrec: SatRec, obs: Observer, rise: number, set: number): Pass | null {
  // Golden-section search for culmination.
  const g = (Math.sqrt(5) - 1) / 2;
  let a = rise;
  let b = set;
  let c = b - g * (b - a);
  let d = a + g * (b - a);
  while (b - a > 1000) {
    const ec = elevation(satrec, obs, c)?.el ?? -90;
    const ed = elevation(satrec, obs, d)?.el ?? -90;
    if (ec > ed) b = d;
    else a = c;
    c = b - g * (b - a);
    d = a + g * (b - a);
  }
  const max = (a + b) / 2;
  const top = elevation(satrec, obs, max);
  const r0 = elevation(satrec, obs, rise);
  const s0 = elevation(satrec, obs, set);
  if (!top || !r0 || !s0) return null;

  const path: PassPoint[] = [];
  const n = Math.max(8, Math.min(120, Math.round((set - rise) / 10_000)));
  let visStart = 0;
  let visEnd = 0;
  let visMax = -90;
  let anyDay = false;
  let anyDarkLit = false;
  for (let k = 0; k <= n; k++) {
    const t = rise + ((set - rise) * k) / n;
    const e = elevation(satrec, obs, t);
    if (!e) continue;
    const sunlit = !inShadow(e.s.r as V3, sunTemeKm(t));
    const sunEl = sunElevation(obs, t, e.s.gmst);
    path.push({ t, az: e.az, el: e.el, sunlit, lat: e.s.lat, lon: e.s.lon });
    if (sunEl > -6) anyDay = true;
    const vis = sunlit && sunEl < -6 && e.el >= MIN_VISIBLE_EL;
    if (sunlit && sunEl < -6) anyDarkLit = true;
    if (vis) {
      if (!visStart) visStart = t;
      visEnd = t;
      visMax = Math.max(visMax, e.el);
    }
  }
  const sunEl = sunElevation(obs, max, top.s.gmst);
  const visible = visStart && visEnd - visStart >= 20_000 ? { start: visStart, end: visEnd, maxEl: visMax } : null;
  const kind: Pass["kind"] = visible ? "visible" : top.el < MIN_VISIBLE_EL ? "low" : anyDay && !anyDarkLit ? "daylight" : "eclipsed";
  return { rise, set, max, riseAz: r0.az, setAz: s0.az, maxAz: top.az, maxEl: top.el, duration: (set - rise) / 1000, sunEl, visible, kind, path };
}

export const PASS_KIND_LABEL: Record<Pass["kind"], string> = {
  visible: "Potentially visible",
  daylight: "Daylight pass",
  eclipsed: "In Earth's shadow",
  low: "Low pass (< 10°)",
};

export function compass(az: number) {
  const dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  return dirs[Math.round(((az % 360) + 360) % 360 / 22.5) % 16];
}
