import type { Catalog } from "./catalog";
import { REGIMES } from "./catalog";
import type { Filters, Highlight } from "@/state/store";

/** Per-object draw state: 0 hidden, 1 dimmed, 2 normal, 3 highlighted. */
export function computeState(cat: Catalog, f: Filters, h: Highlight | null, multi: number[], out = new Float32Array(cat.n)) {
  const hl = h ? new Set(h.ids) : null;
  const ms = multi.length ? new Set(multi) : null;
  const reg = f.regime ? REGIMES.indexOf(f.regime) : -1;
  const [lo, hi] = f.alt;
  for (let i = 0; i < cat.n; i++) {
    let s = 2;
    if (!f.cats[cat.cols.cat[i]]) s = 0;
    else if (reg >= 0 && cat.regime[i] !== reg) s = 0;
    else if (f.sso && !(cat.flags[i] & 1)) s = 0;
    else if (f.polar && !(cat.flags[i] & 2)) s = 0;
    // Altitude band: the orbit must pass through it (the shader then tests the current altitude).
    else if (cat.apogee[i] < lo || cat.perigee[i] > hi) s = 0;
    const id = cat.cols.id[i];
    if (hl) {
      if (hl.has(id)) s = 3;
      else if (s && h?.dimOthers !== false) s = 1;
    }
    if (ms?.has(id)) s = 3;
    out[i] = s;
  }
  return out;
}

export function countVisible(state: Float32Array) {
  let n = 0;
  for (let i = 0; i < state.length; i++) if (state[i] >= 2) n++;
  return n;
}
