"use client";

// The in-browser catalogue: the build-time snapshot, merged with fresher elements from /api/elements
// when that succeeds. One instance, shared by the globe, the worker and every panel.
import { CATEGORIES, GROUPS, CAT, type CatalogColumns, type CatalogFile, type ElementsUpdate, type Source } from "./schema";
import { derive, type Regime } from "../orbit/elements";
import { satrecOf, type ElementFields, type SatRec } from "../orbit/sgp4";

export const REGIMES: Regime[] = ["LEO", "MEO", "GEO", "HEO", "BEYOND"];

export type LiveStatus = { state: "loading" | "live" | "snapshot" | "error"; fetchedAt?: string; message?: string; updated?: number; added?: number };

export class Catalog {
  readonly n: number;
  readonly cols: CatalogColumns;
  readonly generatedAt: string;
  sources: Source[];
  readonly onOrbit: CatalogFile["onOrbit"];
  readonly index = new Map<number, number>();
  // Derived per object
  readonly a: Float32Array;
  readonly perigee: Float32Array;
  readonly apogee: Float32Array;
  readonly period: Float32Array;
  readonly regime: Uint8Array;
  /** bit 0: sun-synchronous, bit 1: polar */
  readonly flags: Uint8Array;
  readonly launchYear: Int16Array;
  readonly searchKey: string[];
  live: LiveStatus = { state: "loading" };
  version = 0;
  private satrecs = new Map<number, SatRec | null>();
  private listeners = new Set<() => void>();

  constructor(file: CatalogFile) {
    this.cols = file.cols;
    this.n = file.cols.id.length;
    this.generatedAt = file.generatedAt;
    this.sources = file.sources;
    this.onOrbit = file.onOrbit;
    this.a = new Float32Array(this.n);
    this.perigee = new Float32Array(this.n);
    this.apogee = new Float32Array(this.n);
    this.period = new Float32Array(this.n);
    this.regime = new Uint8Array(this.n);
    this.flags = new Uint8Array(this.n);
    this.launchYear = new Int16Array(this.n);
    this.searchKey = new Array(this.n);
    for (let i = 0; i < this.n; i++) {
      this.index.set(this.cols.id[i], i);
      this.recompute(i);
      this.launchYear[i] = Number(this.cols.launch[i]?.slice(0, 4)) || 0;
      this.searchKey[i] = `${this.cols.name[i]} ${this.cols.id[i]} ${this.cols.cospar[i]} ${this.cols.owner[i]}`.toLowerCase();
    }
  }

  private recompute(i: number) {
    const d = derive(this.cols.mm[i], this.cols.ecc[i], this.cols.inc[i]);
    this.a[i] = d.a;
    this.perigee[i] = d.perigee;
    this.apogee[i] = d.apogee;
    this.period[i] = d.period;
    this.regime[i] = REGIMES.indexOf(d.regime);
    this.flags[i] = (d.sso ? 1 : 0) | (d.polar ? 2 : 0);
  }

  on(fn: () => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }
  private emit() {
    this.version++;
    for (const fn of this.listeners) fn();
  }

  indexOf(id: number) {
    return this.index.get(id) ?? -1;
  }

  elements(i: number): ElementFields {
    const c = this.cols;
    return { id: c.id[i], name: c.name[i], cospar: c.cospar[i], epoch: c.epoch[i], mm: c.mm[i], ecc: c.ecc[i], inc: c.inc[i], raan: c.raan[i], argp: c.argp[i], ma: c.ma[i], bstar: c.bstar[i], ndot: c.ndot[i], nddot: c.nddot[i], rev: c.rev[i] };
  }

  satrec(i: number): SatRec | null {
    const id = this.cols.id[i];
    if (!this.satrecs.has(id)) this.satrecs.set(id, satrecOf(this.elements(i)));
    return this.satrecs.get(id) ?? null;
  }

  category(i: number) {
    return CATEGORIES[this.cols.cat[i]];
  }

  groupKeys(i: number) {
    return this.cols.groups[i].map((g) => GROUPS[g]?.key).filter(Boolean) as string[];
  }

  inGroup(i: number, key: string) {
    const gi = GROUPS.findIndex((g) => g.key === key);
    return gi >= 0 && this.cols.groups[i].includes(gi);
  }

  /** Name, NORAD id, international designator or owner code. Exact id matches first. */
  search(q: string, limit = 60): number[] {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    const out: number[] = [];
    const asId = Number(s);
    if (Number.isInteger(asId) && this.index.has(asId)) out.push(this.index.get(asId)!);
    const starts: number[] = [];
    const contains: number[] = [];
    for (let i = 0; i < this.n && starts.length < limit; i++) {
      if (out[0] === i) continue;
      const k = this.searchKey[i];
      if (k.startsWith(s)) starts.push(i);
      else if (contains.length < limit && k.includes(s)) contains.push(i);
    }
    // Prefer payloads over their debris in name matches ("COSMOS 2251" before "COSMOS 2251 DEB").
    const rank = (i: number) => (this.cols.cat[i] === CAT.debris ? 2 : this.cols.cat[i] === CAT.rocket ? 1 : 0);
    starts.sort((a, b) => rank(a) - rank(b) || this.cols.name[a].length - this.cols.name[b].length);
    contains.sort((a, b) => rank(a) - rank(b));
    return [...out, ...starts, ...contains].slice(0, limit);
  }

  /** Merges a live element update. Newer epochs replace snapshot elements; nothing else changes. */
  merge(u: ElementsUpdate) {
    let updated = 0;
    for (let k = 0; k < u.cols.id.length; k++) {
      const i = this.index.get(u.cols.id[k]);
      if (i === undefined) continue; // new objects lack SATCAT metadata until the next snapshot
      if (u.cols.epoch[k] <= this.cols.epoch[i]) continue;
      for (const f of ["epoch", "mm", "ecc", "inc", "raan", "argp", "ma", "bstar", "ndot", "nddot", "rev"] as const) this.cols[f][i] = u.cols[f][k];
      this.satrecs.delete(this.cols.id[i]);
      this.recompute(i);
      updated++;
    }
    const known = new Set(this.cols.id);
    const added = u.cols.id.filter((id) => !known.has(id)).length;
    this.sources = [...this.sources.filter((s) => !s.name.startsWith("Live:")), ...u.sources.map((s) => ({ ...s, name: `Live: ${s.name}` }))];
    this.live = { state: "live", fetchedAt: u.fetchedAt, updated, added };
    this.emit();
  }

  setLive(s: LiveStatus) {
    this.live = s;
    this.emit();
  }

  /** Median element epoch (ms), a single number for "how fresh is this data". */
  medianEpoch() {
    const e = [...this.cols.epoch].sort((a, b) => a - b);
    return e[Math.floor(e.length / 2)];
  }
}

let promise: Promise<Catalog> | null = null;
export const catalogRef: { current: Catalog | null } = { current: null };

export function loadCatalog(): Promise<Catalog> {
  if (promise) return promise;
  promise = (async () => {
    const res = await fetch("/data/catalog.json");
    if (!res.ok) throw new Error(`Catalogue snapshot: HTTP ${res.status}`);
    const cat = new Catalog((await res.json()) as CatalogFile);
    catalogRef.current = cat;
    // Fresher elements from CelesTrak, through our cached route. The snapshot stays usable if this fails.
    fetch("/api/elements")
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const u = (await r.json()) as ElementsUpdate;
        if (u.error) throw new Error(u.error);
        cat.merge(u);
      })
      .catch((e: Error) => cat.setLive({ state: "snapshot", message: e.message }));
    return cat;
  })();
  promise.catch(() => (promise = null));
  return promise;
}
