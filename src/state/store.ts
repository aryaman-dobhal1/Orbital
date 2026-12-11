"use client";

import { create } from "zustand";
import { CATEGORIES } from "@/lib/catalog/schema";
import type { Regime } from "@/lib/orbit/elements";
import type { V3 } from "@/lib/orbit/frames";
import type { Pass } from "@/lib/orbit/passes";

/* ── Simulation clock ─────────────────────────────────────────
   Simulated time = base + (now − anchor) × rate while playing. Separate from the render loop: the
   globe samples it each frame, panels sample it a few times a second. */
export type Sim = { base: number; anchor: number; rate: number; playing: boolean };

export function simNow(sim: Sim = useStore.getState().sim) {
  return sim.playing ? sim.base + (performance.now() - sim.anchor) * sim.rate : sim.base;
}

/** "Live" means the clock shows the present at real speed, not merely that data is current. */
export function isLive(sim: Sim = useStore.getState().sim) {
  return sim.playing && sim.rate === 1 && Math.abs(simNow(sim) - Date.now()) < 5000;
}

export const SPEEDS = [1, 10, 60, 100, 500, 1000, 5000] as const;

export type Flight =
  | { kind: "home"; distance?: number }
  | { kind: "latlon"; lat: number; lon: number; distance: number }
  | { kind: "object"; id: number; distance?: number }
  | { kind: "view"; position: V3; target: V3 };

export type FollowMode = "free" | "chase" | "nadir" | "horizon";

export type Filters = {
  /** Visible categories, one flag per CATEGORIES entry. */
  cats: boolean[];
  /** Current altitude band, km. */
  alt: [number, number];
  regime: Regime | null;
  sso: boolean;
  polar: boolean;
};

export type Highlight = { label: string; ids: number[]; note?: string; dimOthers?: boolean };

export type Layers = {
  orbits: boolean;
  clouds: boolean;
  groundTrack: boolean;
  footprint: boolean;
  grid: boolean;
  shells: boolean;
  labels: boolean;
};

export type ObserverLoc = { lat: number; lon: number; elevation: number; name: string };

export type LabOrbit = { a: number; e: number; i: number; raan: number; argp: number; m0: number; epoch: number } | null;

export const DEFAULT_ALT: [number, number] = [0, 400_000];

type State = {
  sim: Sim;
  selected: number | null;
  hovered: number | null;
  follow: FollowMode | null;
  filters: Filters;
  highlight: Highlight | null;
  multi: number[];
  layers: Layers;
  lighting: "real" | "studio" | "night";
  track: { past: number; future: number };
  observer: ObserverLoc | null;
  pass: Pass | null;
  encounter: { a: number; b: number; tca: number; range?: number } | null;
  flight: (Flight & { seq: number; duration?: number }) | null;
  earthLock: boolean;
  introDone: boolean;
  introActive: boolean;
  quality: "high" | "low";
  colors: string[];
  markerScale: number;
  favorites: number[];
  lab: LabOrbit;
  /** Points revealed by the intro (0–1). */
  mode: "explore" | "debris" | "control" | "story";
};

export const DEFAULT_FILTERS: Filters = { cats: CATEGORIES.map(() => true), alt: DEFAULT_ALT, regime: null, sso: false, polar: false };
export const DEFAULT_LAYERS: Layers = { orbits: false, clouds: true, groundTrack: true, footprint: false, grid: false, shells: false, labels: true };

let flightSeq = 0;

export const useStore = create<State>(() => ({
  sim: { base: Date.now(), anchor: 0, rate: 1, playing: true },
  selected: null,
  hovered: null,
  follow: null,
  filters: DEFAULT_FILTERS,
  highlight: null,
  multi: [],
  layers: DEFAULT_LAYERS,
  lighting: "real",
  track: { past: 45, future: 95 },
  observer: null,
  pass: null,
  encounter: null,
  flight: null,
  earthLock: false,
  introDone: false,
  introActive: false,
  quality: "high",
  colors: CATEGORIES.map((c) => c.color),
  markerScale: 1,
  favorites: [],
  lab: null,
  mode: "explore",
}));

export function initClock() {
  useStore.setState({ sim: { base: Date.now(), anchor: performance.now(), rate: 1, playing: true } });
}

/* ── Clock actions ── */
function rebase(patch: Partial<Sim>) {
  const s = useStore.getState().sim;
  const now = simNow(s);
  useStore.setState({ sim: { base: now, anchor: performance.now(), rate: s.rate, playing: s.playing, ...patch } });
}
export const clock = {
  play: () => rebase({ playing: true }),
  pause: () => rebase({ playing: false }),
  toggle: () => rebase({ playing: !useStore.getState().sim.playing }),
  setRate: (rate: number) => rebase({ rate }),
  reverse: () => rebase({ rate: -useStore.getState().sim.rate }),
  jump: (ms: number) => useStore.setState((st) => ({ sim: { ...st.sim, base: ms, anchor: performance.now() } })),
  shift: (dms: number) => rebase({ base: simNow() + dms }),
  live: () => useStore.setState({ sim: { base: Date.now(), anchor: performance.now(), rate: 1, playing: true } }),
};

/* ── Other actions ── */

/** A highlight to apply once the next page has set itself up (pages reset highlights when they unmount). */
/**
 * Carries a highlight from one route to the next. Route cleanups may run before or after the
 * next route's setup, so instead of passing the value along, the highlight is set right away
 * and cleanups leave it alone until `keepUntil`.
 */
export const handoff = {
  keepUntil: 0,
  highlight(h: Highlight) {
    handoff.keepUntil = performance.now() + 3000;
    useStore.setState({ highlight: h });
  },
};
export function fly(f: Flight, duration?: number) {
  useStore.setState({ flight: { ...f, seq: ++flightSeq, duration } });
}

export function select(id: number | null, opts: { fly?: boolean; follow?: FollowMode | null } = {}) {
  const st = useStore.getState();
  useStore.setState({ selected: id, follow: id === null ? null : opts.follow !== undefined ? opts.follow : st.follow && id === st.selected ? st.follow : null });
  if (id !== null && opts.fly) fly({ kind: "object", id });
}

export function setFilters(patch: Partial<Filters>) {
  useStore.setState((s) => ({ filters: { ...s.filters, ...patch } }));
}

export function setLayers(patch: Partial<Layers>) {
  useStore.setState((s) => ({ layers: { ...s.layers, ...patch } }));
}

export function onlyCategories(ids: string[]) {
  setFilters({ cats: CATEGORIES.map((c) => ids.includes(c.id)) });
}

/* ── Persistence (favourites, saved location, colours) ── */
const KEY = "orbital:prefs";
export function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    const patch: Partial<State> = {};
    if (Array.isArray(p.favorites)) patch.favorites = p.favorites.filter((x: unknown) => typeof x === "number");
    if (p.observer && typeof p.observer.lat === "number") patch.observer = p.observer;
    if (Array.isArray(p.colors) && p.colors.length === CATEGORIES.length) patch.colors = p.colors;
    if (p.quality === "low") patch.quality = "low";
    if (typeof p.markerScale === "number") patch.markerScale = p.markerScale;
    useStore.setState(patch);
  } catch {}
  useStore.subscribe((s, prev) => {
    if (s.favorites === prev.favorites && s.observer === prev.observer && s.colors === prev.colors && s.quality === prev.quality && s.markerScale === prev.markerScale) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ favorites: s.favorites, observer: s.observer, colors: s.colors, quality: s.quality, markerScale: s.markerScale }));
    } catch {}
  });
}

export function toggleFavorite(id: number) {
  useStore.setState((s) => ({ favorites: s.favorites.includes(id) ? s.favorites.filter((x) => x !== id) : [...s.favorites, id] }));
}
