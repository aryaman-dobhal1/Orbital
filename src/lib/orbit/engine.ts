"use client";

// Main-thread side of the orbit worker. Owns the latest packed two-body buffer (what the GPU draws)
// and turns worker requests into promises.
import type { Catalog } from "../catalog/catalog";
import { FIELDS } from "./protocol";
import type { Pass } from "./passes";
import type { Observer } from "./sgp4";

export type RefFrame = { t: number; buf: Float32Array; generation: number; failed: number; ms: number };
export type ProximityRow = { index: number; id: number; tca: number; range: number; speed: number };
export type NearestRow = { index: number; id: number; range: number; speed: number };

class Engine {
  private worker: Worker | null = null;
  private generation = 0;
  private seq = 0;
  private req = 0;
  private pending = new Map<number, (v: unknown) => void>();
  private refPending = false;
  private listeners = new Set<(f: RefFrame) => void>();
  ready = false;
  current: RefFrame | null = null;
  lastRefRequest = 0;
  stats = { refMs: 0, initMs: 0 };

  start(cat: Catalog) {
    if (!this.worker) {
      this.worker = new Worker(new URL("../../workers/orbit.worker.ts", import.meta.url), { type: "module" });
      this.worker.onmessage = (ev) => this.onMessage(ev.data);
    }
    this.generation++;
    this.ready = false;
    this.refPending = false;
    const el = new Float64Array(cat.n * FIELDS);
    const c = cat.cols;
    for (let i = 0; i < cat.n; i++) {
      el.set([c.id[i], c.epoch[i], c.mm[i], c.ecc[i], c.inc[i], c.raan[i], c.argp[i], c.ma[i], c.bstar[i], c.ndot[i], c.nddot[i], c.rev[i]], i * FIELDS);
    }
    this.worker.postMessage({ type: "init", elements: el, generation: this.generation }, [el.buffer]);
  }

  private onMessage(m: { type: string; [k: string]: unknown }) {
    if (m.type === "ready") {
      if (m.generation !== this.generation) return;
      this.ready = true;
      this.stats.initMs = m.ms as number;
    } else if (m.type === "ref") {
      this.refPending = false;
      if (m.generation !== this.generation) return;
      this.current = { t: m.t as number, buf: m.buf as Float32Array, generation: m.generation as number, failed: m.failed as number, ms: m.ms as number };
      this.stats.refMs = m.ms as number;
      for (const fn of this.listeners) fn(this.current);
    } else if (m.type === "error") {
      const cb = this.pending.get(m.req as number);
      this.pending.delete(m.req as number);
      cb?.(null);
    } else {
      const cb = this.pending.get(m.req as number);
      this.pending.delete(m.req as number);
      cb?.(m);
    }
  }

  onRef(fn: (f: RefFrame) => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  /** Ask for a fresh SGP4 pack at time t, unless one is already being computed. */
  requestRef(t: number) {
    if (!this.worker || this.refPending) return false;
    this.refPending = true;
    this.lastRefRequest = performance.now();
    this.worker.postMessage({ type: "ref", t, seq: ++this.seq, generation: this.generation });
    return true;
  }

  private call<T>(msg: Record<string, unknown>): Promise<T | null> {
    if (!this.worker) return Promise.resolve(null);
    const req = ++this.req;
    return new Promise((resolve) => {
      this.pending.set(req, resolve as (v: unknown) => void);
      this.worker!.postMessage({ ...msg, req });
    });
  }

  async passes(index: number, observer: Observer, start: number, days: number, limit = 12) {
    const r = await this.call<{ passes: Pass[] }>({ type: "passes", index, observer, start, days, limit });
    return r?.passes ?? [];
  }

  async proximity(index: number, t: number, hours: number) {
    return this.call<{ rows: ProximityRow[]; screened: number }>({ type: "proximity", index, t, hours, limit: 12 });
  }

  async nearest(index: number, t: number, limit = 10) {
    const r = await this.call<{ rows: NearestRow[] }>({ type: "nearest", index, t, limit });
    return r?.rows ?? [];
  }
}

export const engine = new Engine();
