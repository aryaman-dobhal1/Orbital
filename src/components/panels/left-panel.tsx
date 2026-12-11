"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Search, Star } from "lucide-react";
import { useCatalog } from "@/lib/hooks/use-orbital";
import { CATEGORIES, CONSTELLATIONS, GROUPS } from "@/lib/catalog/schema";
import { DEFAULT_ALT, DEFAULT_FILTERS, fly, select, setFilters, setLayers, useStore } from "@/state/store";
import { countVisible, computeState } from "@/lib/catalog/visibility";
import { objectOfTheDay } from "@/lib/content/objects";
import { fmtNum } from "@/lib/format";
import { sound } from "@/lib/sound";
import { cn } from "@/lib/cn";
import type { Catalog } from "@/lib/catalog/catalog";
import type { Regime } from "@/lib/orbit/elements";

export const ALT_BANDS: { label: string; range: [number, number] }[] = [
  { label: "All", range: DEFAULT_ALT },
  { label: "< 400 km", range: [0, 400] },
  { label: "400–600", range: [400, 600] },
  { label: "600–800", range: [600, 800] },
  { label: "800–1,000", range: [800, 1000] },
  { label: "1,000–2,000", range: [1000, 2000] },
  { label: "> 2,000 km", range: [2000, DEFAULT_ALT[1]] },
];

export function Collapsible({ title, children, defaultOpen = true, aside }: { title: string; children: React.ReactNode; defaultOpen?: boolean; aside?: React.ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-t border-line">
      <button type="button" className="flex w-full items-center justify-between px-4 py-2.5 text-left" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="text-[12.5px] font-medium text-white/85">{title}</span>
        <span className="flex items-center gap-2">
          {aside}
          <ChevronDown size={13} className={cn("text-dim transition-transform", open && "rotate-180")} />
        </span>
      </button>
      {open && <div className="px-4 pb-3">{children}</div>}
    </section>
  );
}

export function SearchBox({ onPick, placeholder = "Name, NORAD id, COSPAR id, owner…" }: { onPick?: (id: number) => void; placeholder?: string }) {
  const cat = useCatalog();
  const [q, setQ] = useState("");
  const [focus, setFocus] = useState(-1);
  const res = useMemo(() => (cat && q.trim().length >= 2 ? cat.search(q, 30) : []), [cat, q]);
  const colors = useStore((s) => s.colors);
  const pick = (i: number) => {
    const id = cat!.cols.id[i];
    sound.select();
    if (onPick) onPick(id);
    else select(id, { fly: true });
    setQ("");
  };
  return (
    <div className="relative">
      <label className="relative block">
        <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-dim" />
        <input
          className="field !pl-8"
          placeholder={placeholder}
          value={q}
          aria-label="Search the catalogue"
          aria-autocomplete="list"
          onChange={(e) => {
            setQ(e.target.value);
            setFocus(-1);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") setFocus((f) => Math.min(res.length - 1, f + 1));
            if (e.key === "ArrowUp") setFocus((f) => Math.max(0, f - 1));
            if (e.key === "Enter" && res.length) pick(res[Math.max(0, focus)]);
            if (e.key === "Escape") setQ("");
          }}
        />
      </label>
      {q.trim().length >= 2 && (
        <div className="panel absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto scroll-thin" role="listbox">
          {res.length === 0 && <p className="px-3 py-2 text-[12px] text-dim">No objects match “{q}”.</p>}
          {res.map((i, k) => (
            <button key={i} type="button" role="option" aria-selected={k === focus} className={cn("row-hover flex w-full items-center gap-2 px-3 py-1.5 text-left", k === focus && "bg-cyan/10")} onClick={() => pick(i)}>
              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: colors[cat!.cols.cat[i]] }} />
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-white">{cat!.cols.name[i]}</span>
              <span className="num text-[11px] text-dim">{cat!.cols.id[i]}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function useCategoryCounts(cat: Catalog | null) {
  return useMemo(() => {
    const n = new Array(CATEGORIES.length).fill(0);
    if (cat) for (let i = 0; i < cat.n; i++) n[cat.cols.cat[i]]++;
    return n as number[];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat, cat?.version]);
}

export function CategoryFilters({ only }: { only?: string[] }) {
  const cat = useCatalog();
  const filters = useStore((s) => s.filters);
  const colors = useStore((s) => s.colors);
  const counts = useCategoryCounts(cat);
  return (
    <div className="space-y-0.5">
      {CATEGORIES.map((c, k) =>
        only && !only.includes(c.id) ? null : (
          <label key={c.id} className="row-hover flex cursor-pointer items-center gap-2 py-1 pl-2 pr-1" title={c.note}>
            <input type="checkbox" className="sr-only" checked={filters.cats[k]} onChange={() => (setFilters({ cats: filters.cats.map((v, j) => (j === k ? !v : v)) }), sound.tick())} />
            <span className={cn("h-2 w-2 rounded-full border", filters.cats[k] ? "" : "opacity-30")} style={{ background: filters.cats[k] ? colors[k] : "transparent", borderColor: colors[k] }} />
            <span className={cn("flex-1 text-[12.5px]", filters.cats[k] ? "text-white" : "text-dim line-through")}>{c.label}</span>
            <span className="num text-[11px] text-dim">{fmtNum(counts[k])}</span>
          </label>
        ),
      )}
      <div className="flex gap-1 pt-1.5">
        <button type="button" className="btn btn-sm" onClick={() => setFilters({ cats: CATEGORIES.map(() => true) })}>
          All
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setFilters({ cats: CATEGORIES.map((c) => !["debris", "rocket", "inactive", "unknown"].includes(c.id)) })}>
          Active only
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setFilters({ cats: CATEGORIES.map((c) => ["debris", "rocket", "inactive", "unknown"].includes(c.id)) })}>
          Debris & derelicts
        </button>
      </div>
    </div>
  );
}

export function AltitudeFilter() {
  const alt = useStore((s) => s.filters.alt);
  const [lo, setLo] = useState(String(alt[0]));
  const [hi, setHi] = useState(alt[1] >= DEFAULT_ALT[1] ? "" : String(alt[1]));
  useEffect(() => {
    setLo(String(alt[0]));
    setHi(alt[1] >= DEFAULT_ALT[1] ? "" : String(alt[1]));
  }, [alt]);
  return (
    <div>
      <div className="flex flex-wrap gap-1">
        {ALT_BANDS.map((b) => (
          <button key={b.label} type="button" className="btn btn-sm" aria-pressed={alt[0] === b.range[0] && alt[1] === b.range[1]} onClick={() => setFilters({ alt: b.range })}>
            {b.label}
          </button>
        ))}
      </div>
      <form
        className="mt-2 flex items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          const a = Math.max(0, Number(lo) || 0);
          const b = hi.trim() ? Number(hi) : DEFAULT_ALT[1];
          if (Number.isFinite(b) && b > a) setFilters({ alt: [a, b] });
        }}
      >
        <input className="field num !w-20 !py-1 text-[12px]" inputMode="numeric" value={lo} onChange={(e) => setLo(e.target.value)} aria-label="Minimum altitude, km" />
        <span className="text-dim">–</span>
        <input className="field num !w-20 !py-1 text-[12px]" inputMode="numeric" value={hi} placeholder="∞" onChange={(e) => setHi(e.target.value)} aria-label="Maximum altitude, km" />
        <span className="text-[11px] text-dim">km</span>
        <button type="submit" className="btn btn-sm ml-auto">
          Apply
        </button>
      </form>
      <p className="mt-1 text-[10.5px] text-dim">Filters on each object&apos;s current altitude above the surface.</p>
    </div>
  );
}

export const REGIME_BUTTONS: { k: Regime | "SSO" | "POLAR"; label: string }[] = [
  { k: "LEO", label: "LEO" },
  { k: "MEO", label: "MEO" },
  { k: "GEO", label: "GEO" },
  { k: "HEO", label: "HEO" },
  { k: "SSO", label: "Sun-sync" },
  { k: "POLAR", label: "Polar" },
];

export function RegimeFilter() {
  const f = useStore((s) => s.filters);
  return (
    <div className="flex flex-wrap gap-1">
      <button type="button" className="btn btn-sm" aria-pressed={!f.regime && !f.sso && !f.polar} onClick={() => setFilters({ regime: null, sso: false, polar: false })}>
        All
      </button>
      {REGIME_BUTTONS.map((r) => {
        const on = r.k === "SSO" ? f.sso : r.k === "POLAR" ? f.polar : f.regime === r.k;
        return (
          <button
            key={r.k}
            type="button"
            className="btn btn-sm"
            aria-pressed={on}
            onClick={() => {
              if (r.k === "SSO") setFilters({ sso: !f.sso, regime: f.sso ? f.regime : "LEO" });
              else if (r.k === "POLAR") setFilters({ polar: !f.polar });
              else setFilters({ regime: on ? null : r.k, sso: false });
            }}
          >
            {r.label}
          </button>
        );
      })}
    </div>
  );
}

export function highlightGroup(cat: Catalog, key: string, label: string) {
  const gi = GROUPS.findIndex((g) => g.key === key);
  const ids: number[] = [];
  for (let i = 0; i < cat.n; i++) if (cat.cols.groups[i].includes(gi)) ids.push(cat.cols.id[i]);
  useStore.setState({ highlight: { label, ids } });
  return ids;
}

export function ConstellationButtons() {
  const cat = useCatalog();
  const h = useStore((s) => s.highlight);
  if (!cat) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {CONSTELLATIONS.map((c) => (
        <button key={c.group} type="button" className="btn btn-sm" aria-pressed={h?.label === c.label} onClick={() => (h?.label === c.label ? useStore.setState({ highlight: null }) : highlightGroup(cat, c.group, c.label), sound.tick())}>
          {c.label}
        </button>
      ))}
      {[
        ["geo", "GEO belt (active)"],
        ["fengyun-1c-debris", "Fengyun-1C debris"],
        ["cosmos-2251-debris", "Cosmos 2251 debris"],
        ["iridium-33-debris", "Iridium 33 debris"],
        ["cosmos-1408-debris", "Cosmos 1408 debris"],
        ["last-30-days", "Launched last 30 days"],
      ].map(([k, l]) => (
        <button key={k} type="button" className="btn btn-sm" aria-pressed={h?.label === l} onClick={() => (h?.label === l ? useStore.setState({ highlight: null }) : highlightGroup(cat, k, l), sound.tick())}>
          {l}
        </button>
      ))}
    </div>
  );
}

function ObservationStation() {
  const cat = useCatalog();
  const favs = useStore((s) => s.favorites);
  const colors = useStore((s) => s.colors);
  if (!cat) return null;
  return favs.length === 0 ? (
    <p className="text-[11.5px] leading-snug text-dim">
      Star an object (<Star size={10} className="inline" />) in its panel to keep it here. Saved in this browser only.
    </p>
  ) : (
    <div>
      {favs.map((id) => {
        const i = cat.indexOf(id);
        if (i < 0) return null;
        return (
          <button key={id} type="button" className="row-hover flex w-full items-center gap-2 py-1 pl-2 text-left" onClick={() => select(id, { fly: true })}>
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: colors[cat.cols.cat[i]] }} />
            <span className="flex-1 truncate text-[12px] text-white">{cat.cols.name[i]}</span>
            <span className="num text-[11px] text-dim">{id}</span>
          </button>
        );
      })}
      <button type="button" className="btn btn-sm mt-2" onClick={() => useStore.setState({ highlight: { label: "My observation station", ids: favs } })}>
        Show all on globe
      </button>
    </div>
  );
}

function ObjectOfTheDay() {
  const cat = useCatalog();
  if (!cat) return null;
  const n = objectOfTheDay(Date.now(), (id) => cat.indexOf(id) >= 0);
  if (!n) return null;
  return (
    <button type="button" className="well row-hover block w-full px-3 py-2.5 text-left" onClick={() => select(n.id, { fly: true })}>
      <span className="hud !text-[11px] !text-amber">Object of the day</span>
      <span className="mt-0.5 block text-[13px] text-white">{n.title}</span>
      <span className="mt-1 line-clamp-3 block text-[11.5px] leading-snug text-silver">{n.summary}</span>
    </button>
  );
}

export function VisibleCount() {
  const cat = useCatalog();
  const filters = useStore((s) => s.filters);
  const h = useStore((s) => s.highlight);
  const n = useMemo(() => (cat ? countVisible(computeState(cat, filters, h, [])) : 0), [cat, filters, h]);
  if (!cat) return null;
  return (
    <span className="num text-[11px] text-silver">
      {fmtNum(n)} <span className="text-dim">/ {fmtNum(cat.n)} shown</span>
    </span>
  );
}

export function LeftPanel() {
  const layers = useStore((s) => s.layers);
  const earthLock = useStore((s) => s.earthLock);
  const h = useStore((s) => s.highlight);
  const filters = useStore((s) => s.filters);
  const [open, setOpen] = useState(true);
  const dirty = JSON.stringify(filters) !== JSON.stringify(DEFAULT_FILTERS) || h;
  return (
    <aside className={cn("panel pointer-events-auto fixed left-3 top-[4.25rem] z-20 hidden w-[19.5rem] flex-col sm:flex", open ? "max-h-[calc(100vh-var(--tb,9.75rem)-5rem)]" : "")} aria-label="Filters and layers">
      <div className="flex items-center justify-between px-4 pb-2.5 pt-3">
        <div>
          <p className="display text-[16px] leading-tight text-white">What&apos;s in orbit</p>
          <VisibleCount />
        </div>
        <div className="flex items-center gap-1">
          {dirty && (
            <button type="button" className="btn btn-sm" onClick={() => useStore.setState({ filters: DEFAULT_FILTERS, highlight: null })}>
              Reset
            </button>
          )}
          <button type="button" className="btn btn-sm btn-ghost" aria-expanded={open} aria-label={open ? "Collapse panel" : "Expand panel"} onClick={() => setOpen((v) => !v)}>
            <ChevronDown size={13} className={cn("transition-transform", open && "rotate-180")} />
          </button>
        </div>
      </div>
      {open && (
        <div className="min-h-0 flex-1 overflow-y-auto scroll-thin">
          <div className="px-4 pb-3">
            <SearchBox />
          </div>
          {h && (
            <div className="mx-4 mb-3 flex items-center justify-between border border-cyan/40 bg-cyan/5 px-2.5 py-1.5">
              <span className="text-[12px] text-cyan">
                Highlighting {h.label} <span className="num text-dim">({fmtNum(h.ids.length)})</span>
              </span>
              <button type="button" className="text-[11px] text-silver hover:text-white" onClick={() => useStore.setState({ highlight: null })}>
                Clear
              </button>
            </div>
          )}
          <Collapsible title="Object categories">
            <CategoryFilters />
          </Collapsible>
          <Collapsible title="Altitude band" defaultOpen={false}>
            <AltitudeFilter />
          </Collapsible>
          <Collapsible title="Orbital regime" defaultOpen={false}>
            <RegimeFilter />
          </Collapsible>
          <Collapsible title="Constellations & groups" defaultOpen={false}>
            <ConstellationButtons />
          </Collapsible>
          <Collapsible title="Layers" defaultOpen={false}>
            {(
              [
                ["orbits", "Orbit rings (when ≤ 2,500 objects shown)"],
                ["shells", "Density shells by altitude"],
                ["grid", "Latitude/longitude grid"],
                ["labels", "Station labels"],
                ["clouds", "Clouds"],
              ] as const
            ).map(([k, l]) => (
              <label key={k} className="flex items-center gap-2 py-1 text-[12px] text-silver">
                <input type="checkbox" className="accent-cyan" checked={layers[k]} onChange={(e) => setLayers({ [k]: e.target.checked })} /> {l}
              </label>
            ))}
            <label className="flex items-center gap-2 py-1 text-[12px] text-silver">
              <input type="checkbox" className="accent-cyan" checked={earthLock} onChange={(e) => useStore.setState({ earthLock: e.target.checked })} /> Rotate camera with the Earth
            </label>
            <button type="button" className="btn btn-sm mt-1" onClick={() => fly({ kind: "home" })}>
              Reset camera
            </button>
          </Collapsible>
          <Collapsible title="My observation station" defaultOpen={false}>
            <ObservationStation />
          </Collapsible>
          <div className="border-t border-line p-4">
            <ObjectOfTheDay />
          </div>
        </div>
      )}
    </aside>
  );
}
