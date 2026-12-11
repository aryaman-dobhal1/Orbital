/// <reference lib="webworker" />
// The orbital propagation engine, off the main thread.
//
//   init       build SGP4 records for every object (elements arrive as a flat Float64Array)
//   ref        SGP4 for every object at time t → packed two-body ellipses for the GPU (see kepler.ts)
//   passes     pass prediction for one object over an observer
//   proximity  geometric close-approach screening of one object against the catalogue
//   nearest    the objects closest to one object at an instant
import { json2satrec } from "@/lib/orbit/satellite";
import { stateAt, type SatRec } from "../lib/orbit/sgp4";
import { packState, STRIDE } from "../lib/orbit/kepler";
import { predictPasses } from "../lib/orbit/passes";
import { MU, RE } from "../lib/orbit/elements";
import { FIELDS } from "../lib/orbit/protocol";

let recs: (SatRec | null)[] = [];
let ids: number[] = [];
let peri: Float32Array = new Float32Array(0);
let apo: Float32Array = new Float32Array(0);

function build(el: Float64Array) {
  const n = el.length / FIELDS;
  recs = new Array(n);
  ids = new Array(n);
  peri = new Float32Array(n);
  apo = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * FIELDS;
    ids[i] = el[o];
    try {
      const s = json2satrec({
        OBJECT_NAME: "",
        OBJECT_ID: "",
        EPOCH: new Date(el[o + 1]).toISOString().replace("Z", ""),
        MEAN_MOTION: el[o + 2],
        ECCENTRICITY: el[o + 3],
        INCLINATION: el[o + 4],
        RA_OF_ASC_NODE: el[o + 5],
        ARG_OF_PERICENTER: el[o + 6],
        MEAN_ANOMALY: el[o + 7],
        NORAD_CAT_ID: el[o],
        ELEMENT_SET_NO: 999,
        BSTAR: el[o + 8],
        MEAN_MOTION_DOT: el[o + 9],
        MEAN_MOTION_DDOT: el[o + 10],
        REV_AT_EPOCH: el[o + 11],
      });
      recs[i] = s.error ? null : s;
    } catch {
      recs[i] = null;
    }
    const nRad = (el[o + 2] * 2 * Math.PI) / 86400;
    const a = Math.cbrt(MU / (nRad * nRad));
    peri[i] = a * (1 - el[o + 3]) - RE;
    apo[i] = a * (1 + el[o + 3]) - RE;
  }
}

function pack(t: number) {
  const n = recs.length;
  const buf = new Float32Array(n * STRIDE);
  let failed = 0;
  for (let i = 0; i < n; i++) {
    const r = recs[i];
    const s = r ? stateAt(r, t) : null;
    // Objects that have re-entered (SGP4 error or a radius below the surface) are hidden.
    if (!s || s.radius < 6378 || !packState(s.r, s.v, buf, i * STRIDE)) {
      buf.fill(0, i * STRIDE, (i + 1) * STRIDE);
      failed++;
    }
  }
  return { buf, failed };
}

type V = [number, number, number];

function proximity(target: number, t0: number, hours: number, margin: number, limit: number) {
  const tr = recs[target];
  if (!tr) return [];
  const cands: number[] = [];
  for (let j = 0; j < recs.length; j++) {
    if (j === target || !recs[j]) continue;
    if (apo[j] + margin < peri[target] || peri[j] - margin > apo[target]) continue;
    cands.push(j);
  }
  const seg = 20 * 60_000; // refit two-body every 20 minutes
  const step = 15_000;
  const best = new Map<number, { d: number; t: number }>();
  const tb = new Float32Array(STRIDE);
  const cb = new Float32Array(cands.length * STRIDE);
  const ok = new Uint8Array(cands.length);
  const pos = (b: Float32Array, o: number, dt: number, out: V, vel: V) => {
    const e = b[o + 6];
    const n = b[o + 7];
    let M = (b[o + 8] + n * dt) % (2 * Math.PI);
    if (M < 0) M += 2 * Math.PI;
    let E = e > 0.8 ? Math.PI : M;
    for (let k = 0; k < 8; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    const c = Math.cos(E) - e;
    const s = Math.sin(E);
    out[0] = b[o] * c + b[o + 3] * s;
    out[1] = b[o + 1] * c + b[o + 4] * s;
    out[2] = b[o + 2] * c + b[o + 5] * s;
    const f = n / (1 - e * Math.cos(E));
    const ce = Math.cos(E);
    vel[0] = f * (-s * b[o] + ce * b[o + 3]);
    vel[1] = f * (-s * b[o + 1] + ce * b[o + 4]);
    vel[2] = f * (-s * b[o + 2] + ce * b[o + 5]);
  };
  const R = 6371; // scene unit in km
  const pt: V = [0, 0, 0];
  const vt: V = [0, 0, 0];
  const pc: V = [0, 0, 0];
  const vc: V = [0, 0, 0];
  for (let s0 = t0; s0 < t0 + hours * 3600_000; s0 += seg) {
    const st = stateAt(tr, s0);
    if (!st || !packState(st.r, st.v, tb, 0)) continue;
    for (let k = 0; k < cands.length; k++) {
      const s = stateAt(recs[cands[k]]!, s0);
      ok[k] = s && s.radius > 6378 && packState(s.r, s.v, cb, k * STRIDE) ? 1 : 0;
    }
    for (let t = 0; t < seg; t += step) {
      const dt = t / 1000;
      pos(tb, 0, dt, pt, vt);
      for (let k = 0; k < cands.length; k++) {
        if (!ok[k]) continue;
        pos(cb, k * STRIDE, dt, pc, vc);
        const dx = (pc[0] - pt[0]) * R;
        const dy = (pc[1] - pt[1]) * R;
        const dz = (pc[2] - pt[2]) * R;
        // Cheap reject: too far to close within one step even head-on (16 km/s).
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > 300 * 300 && d2 > (16 * step) / 1000 * ((16 * step) / 1000) * 1.2) continue;
        const ux = (vc[0] - vt[0]) * R;
        const uy = (vc[1] - vt[1]) * R;
        const uz = (vc[2] - vt[2]) * R;
        const uu = ux * ux + uy * uy + uz * uz;
        let tau = uu > 0 ? -(dx * ux + dy * uy + dz * uz) / uu : 0;
        tau = Math.max(0, Math.min(step / 1000, tau));
        const d = Math.hypot(dx + ux * tau, dy + uy * tau, dz + uz * tau);
        const id = cands[k];
        const prev = best.get(id);
        if (!prev || d < prev.d) best.set(id, { d, t: s0 + t + tau * 1000 });
      }
    }
  }
  // Refine the closest candidates with SGP4 directly.
  const top = [...best.entries()].sort((a, b) => a[1].d - b[1].d).slice(0, limit * 2);
  const out = [] as { index: number; id: number; tca: number; range: number; speed: number }[];
  for (const [j, guess] of top) {
    let a = guess.t - 60_000;
    let b = guess.t + 60_000;
    const g = (Math.sqrt(5) - 1) / 2;
    const dist = (t: number) => {
      const p = stateAt(tr, t);
      const q = stateAt(recs[j]!, t);
      return p && q ? Math.hypot(p.r[0] - q.r[0], p.r[1] - q.r[1], p.r[2] - q.r[2]) : Infinity;
    };
    let c = b - g * (b - a);
    let d = a + g * (b - a);
    while (b - a > 50) {
      if (dist(c) < dist(d)) b = d;
      else a = c;
      c = b - g * (b - a);
      d = a + g * (b - a);
    }
    const tca = (a + b) / 2;
    const p = stateAt(tr, tca);
    const q = stateAt(recs[j]!, tca);
    if (!p || !q) continue;
    out.push({ index: j, id: ids[j], tca, range: Math.hypot(p.r[0] - q.r[0], p.r[1] - q.r[1], p.r[2] - q.r[2]), speed: Math.hypot(p.v[0] - q.v[0], p.v[1] - q.v[1], p.v[2] - q.v[2]) });
  }
  return { rows: out.sort((x, y) => x.range - y.range).slice(0, limit), screened: cands.length };
}

function nearest(target: number, t: number, limit: number) {
  const tr = recs[target];
  const p = tr ? stateAt(tr, t) : null;
  if (!p) return [];
  const out: { index: number; id: number; range: number; speed: number }[] = [];
  for (let j = 0; j < recs.length; j++) {
    if (j === target || !recs[j]) continue;
    if (apo[j] + 100 < peri[target] || peri[j] - 100 > apo[target]) continue;
    const q = stateAt(recs[j]!, t);
    if (!q || q.radius < 6378) continue;
    const range = Math.hypot(p.r[0] - q.r[0], p.r[1] - q.r[1], p.r[2] - q.r[2]);
    // Docked modules share the station's elements: ignore co-located objects.
    if (range < 0.05) continue;
    out.push({ index: j, id: ids[j], range, speed: Math.hypot(p.v[0] - q.v[0], p.v[1] - q.v[1], p.v[2] - q.v[2]) });
  }
  return out.sort((a, b) => a.range - b.range).slice(0, limit);
}

self.onmessage = (ev: MessageEvent) => {
  const m = ev.data;
  try {
    if (m.type === "init") {
      const t = performance.now();
      build(m.elements as Float64Array);
      self.postMessage({ type: "ready", n: recs.length, ms: performance.now() - t, generation: m.generation });
    } else if (m.type === "ref") {
      const t = performance.now();
      const { buf, failed } = pack(m.t);
      (self as unknown as Worker).postMessage({ type: "ref", t: m.t, seq: m.seq, generation: m.generation, buf, failed, ms: performance.now() - t }, [buf.buffer]);
    } else if (m.type === "passes") {
      const r = recs[m.index];
      const passes = r ? predictPasses(r, m.observer, m.start, m.days, { limit: m.limit ?? 12, minMaxEl: m.minMaxEl ?? 0 }) : [];
      self.postMessage({ type: "passes", req: m.req, passes });
    } else if (m.type === "proximity") {
      const res = proximity(m.index, m.t, m.hours ?? 6, m.margin ?? 25, m.limit ?? 12);
      self.postMessage({ type: "proximity", req: m.req, ...res });
    } else if (m.type === "nearest") {
      self.postMessage({ type: "nearest", req: m.req, rows: nearest(m.index, m.t, m.limit ?? 10) });
    }
  } catch (e) {
    self.postMessage({ type: "error", req: m.req, message: (e as Error).message });
  }
};
