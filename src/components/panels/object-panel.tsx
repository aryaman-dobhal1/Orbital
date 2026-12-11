"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Crosshair, ExternalLink, Eye, GitCompareArrows, Link2, Navigation, Radar, Star, X } from "lucide-react";
import { useCatalog, useSelectedState, useSimTime } from "@/lib/hooks/use-orbital";
import { fly, select, setLayers, toggleFavorite, useStore, type FollowMode } from "@/state/store";
import { CATEGORIES, GROUPS } from "@/lib/catalog/schema";
import { NOTE_BY_ID } from "@/lib/content/objects";
import { loadCodes, type Codes } from "@/lib/catalog/stats";
import { elementAgeDays, freshness, stateAt } from "@/lib/orbit/sgp4";
import { inShadow, sunTemeKm } from "@/lib/orbit/frames";
import { REGIMES } from "@/lib/catalog/catalog";
import { fmtAge, fmtLat, fmtLon, fmtNum, fmtUtc } from "@/lib/format";
import { sound } from "@/lib/sound";
import { cn } from "@/lib/cn";
import { shareUrl } from "@/components/shell/share-sync";
import { ISS_ENLARGEMENT } from "@/components/globe/models";
import { ProximityList } from "./proximity";

export const OPS: Record<string, string> = { "+": "Operational", "-": "Nonoperational", P: "Partially operational", B: "Backup", S: "Spare", X: "Extended mission", D: "Decayed", "?": "Unknown", "": "Not stated" };
export const REGIME_LABEL: Record<string, string> = { LEO: "Low Earth orbit", MEO: "Medium Earth orbit", GEO: "Geosynchronous", HEO: "Highly elliptical", BEYOND: "Above GEO" };

export function useCodes() {
  const [codes, setCodes] = useState<Codes | null>(null);
  useEffect(() => {
    loadCodes().then(setCodes, () => {});
  }, []);
  return codes;
}

export function Row({ k, v, sub, tone }: { k: string; v: React.ReactNode; sub?: string; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-[3px]">
      <span className="text-[11.5px] text-silver">{k}</span>
      <span className={cn("num text-right text-[12px]", tone ?? "text-white")}>
        {v}
        {sub && <span className="ml-1 text-[11px] text-dim">{sub}</span>}
      </span>
    </div>
  );
}

export function Section({ title, badge, children }: { title: string; badge?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="border-t border-line px-4 py-3">
      <div className="mb-1.5 flex items-center justify-between">
        <h3 className="text-[12.5px] font-medium text-white/85">{title}</h3>
        {badge}
      </div>
      {children}
    </section>
  );
}

export function Telemetry({ index }: { index: number }) {
  const fromFrame = useSelectedState(5);
  const t = useSimTime(5);
  const cat = useCatalog();
  // The globe's frame loop fills selectedState; until its first frame (or with no globe, as on
  // the database page) propagate here, so "can't propagate" only shows when SGP4 really fails.
  const rec = !fromFrame && cat ? cat.satrec(index) : null;
  const s = fromFrame ?? (rec ? stateAt(rec, t) : null);
  if (!s) return <p className="text-[12px] text-amber">SGP4 cannot propagate these elements at this time (likely decayed or far from the element epoch).</p>;
  const dark = inShadow(s.r, sunTemeKm(t));
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        {[
          ["Altitude", fmtNum(s.alt, 1), "km"],
          ["Speed", fmtNum(s.speed, 3), "km/s"],
          ["Radius", fmtNum(s.radius, 0), "km"],
        ].map(([k, v, u]) => (
          <div key={k} className="well px-2 py-1.5">
            <div className="hud !text-[11px]">{k}</div>
            <div className="num text-[15px] leading-tight text-white">{v}</div>
            <div className="num text-[10.5px] text-dim">{u}</div>
          </div>
        ))}
      </div>
      <Row k="Sub-satellite point" v={`${fmtLat(s.lat)}, ${fmtLon(s.lon)}`} />
      <Row k="Illumination" v={dark ? "In Earth's shadow" : "Sunlit"} tone={dark ? "text-silver" : "text-white"} />
      <p className="mt-1.5 text-[10.5px] leading-snug text-dim">Calculated with SGP4 from public orbital elements at the simulated time. This is an orbit prediction, not spacecraft telemetry. Altitude is above the WGS-84 ellipsoid; radius is distance from Earth&apos;s centre.</p>
    </>
  );
}

export function ObjectFacts({ index, codes }: { index: number; codes: Codes | null }) {
  const cat = useCatalog()!;
  const c = cat.cols;
  const t = useSimTime(1);
  const age = elementAgeDays(c.epoch[index], t);
  const fr = freshness(age);
  const groups = c.groups[index].map((g) => GROUPS[g]?.label).filter(Boolean);
  const regime = REGIMES[cat.regime[index]];
  return (
    <>
      <Section title="Orbit (mean elements)">
        <Row k="Regime" v={REGIME_LABEL[regime] ?? regime} sub={[cat.flags[index] & 1 ? "sun-synchronous" : "", cat.flags[index] & 2 ? "polar" : ""].filter(Boolean).join(", ")} />
        <Row k="Perigee × apogee" v={`${fmtNum(cat.perigee[index])} × ${fmtNum(cat.apogee[index])}`} sub="km" />
        <Row k="Period" v={fmtNum(cat.period[index], 2)} sub="min" />
        <Row k="Inclination" v={fmtNum(c.inc[index], 4)} sub="°" />
        <Row k="Eccentricity" v={fmtNum(c.ecc[index], 7)} />
        <Row k="Mean motion" v={fmtNum(c.mm[index], 8)} sub="rev/day" />
        <Row k="RAAN · arg. of perigee" v={`${fmtNum(c.raan[index], 3)}° · ${fmtNum(c.argp[index], 3)}°`} />
        <Row k="Semi-major axis" v={fmtNum(cat.a[index], 1)} sub="km" />
        <Row k="B* drag term" v={c.bstar[index].toExponential(3)} sub="1/ER" />
        <Row k="Revolutions at epoch" v={fmtNum(c.rev[index])} />
      </Section>
      <Section
        title="Data"
        badge={<span className={cn("chip !text-[11px]", fr.level === "fresh" ? "!text-cyan" : fr.level === "aging" ? "!text-silver" : fr.level === "stale" ? "!text-amber" : "!text-red")}>{fr.label}</span>}
      >
        <Row k="Element epoch" v={fmtUtc(c.epoch[index])} sub="UTC" />
        <Row k="Element age at sim time" v={age >= 0 ? `${age.toFixed(2)} days` : `${(-age).toFixed(2)} days before epoch`} />
        <Row k="Element source" v={cat.live.state === "live" ? "CelesTrak (live, cached ≤ 2 h)" : "CelesTrak snapshot"} sub={cat.live.state === "live" ? "" : fmtAge(Date.now() - Date.parse(cat.generatedAt))} />
        <p className="mt-1 text-[10.5px] leading-snug text-dim">GP elements are fitted to tracking data; SGP4 predictions drift by kilometres per day from the epoch, faster for low, draggy orbits.</p>
      </Section>
      <Section title="Identification (SATCAT)">
        <Row k="Object type" v={({ PAY: "Payload", "R/B": "Rocket body", DEB: "Debris", UNK: "Unknown" } as Record<string, string>)[c.type[index]] ?? c.type[index]} />
        <Row k="Operational status" v={OPS[c.ops[index]] ?? c.ops[index]} />
        <Row k="Owner / source" v={c.owner[index] ? (codes?.owners[c.owner[index]] ?? c.owner[index]) : "—"} />
        <Row k="Launch date" v={c.launch[index] || "—"} />
        <Row k="Launch site" v={c.site[index] ? (codes?.sites[c.site[index]] ?? c.site[index]) : "—"} />
        <Row k="Radar cross-section" v={c.rcs[index] !== null ? `${c.rcs[index]} m²` : "Not published"} />
        {groups.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {groups.map((g) => (
              <span key={g} className="chip !text-[11px]">
                {g}
              </span>
            ))}
          </div>
        )}
      </Section>
    </>
  );
}

export function MissionNote({ id }: { id: number; cospar?: string }) {
  const note = NOTE_BY_ID.get(id);
  return (
    <Section title="Mission">
      {note ? (
        <>
          <p className="text-[12.5px] font-medium text-white">{note.title}</p>
          <p className="mt-1 text-[12px] leading-relaxed text-silver">{note.summary}</p>
          {note.facts?.map(([k, v]) => <Row key={k} k={k} v={v} />)}
        </>
      ) : (
        <p className="text-[11.5px] leading-snug text-dim">No curated mission description for this object. ORBITAL only describes missions from cited sources; the public records below have more.</p>
      )}
      <div className="mt-2 flex flex-col gap-1">
        {[...(note?.sources ?? []), { label: "CelesTrak SATCAT record", url: `https://celestrak.org/satcat/table-satcat.php?CATNR=${id}` }, { label: "Current elements (CelesTrak OMM)", url: `https://celestrak.org/NORAD/elements/gp.php?CATNR=${id}&FORMAT=JSON-PRETTY` }].map((s) => (
          <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-[11.5px] text-blue hover:text-cyan">
            <ExternalLink size={11} /> {s.label}
          </a>
        ))}
      </div>
    </Section>
  );
}

const FOLLOW: { k: FollowMode; label: string }[] = [
  { k: "chase", label: "Chase" },
  { k: "free", label: "Orbit" },
  { k: "nadir", label: "Above" },
  { k: "horizon", label: "Horizon" },
];

export function FollowControls({ id }: { id: number }) {
  const follow = useStore((s) => s.follow);
  const selected = useStore((s) => s.selected);
  const active = selected === id ? follow : null;
  return (
    <div>
      <div className="flex flex-wrap gap-1">
        {FOLLOW.map((f) => (
          <button
            key={f.k}
            type="button"
            className="btn btn-sm"
            aria-pressed={active === f.k}
            onClick={() => {
              sound.whoosh(1.2);
              if (selected !== id) select(id);
              useStore.setState({ follow: active === f.k ? null : f.k });
            }}
          >
            {f.label}
          </button>
        ))}
        {active && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => useStore.setState({ follow: null })}>
            Exit
          </button>
        )}
      </div>
      {active && <p className="mt-1.5 text-[10.5px] text-dim">Scroll to change distance. The model is simplified and enlarged{id === 25544 ? ` about ${ISS_ENLARGEMENT}×` : ""} relative to the Earth so it can be seen; the orbit and the planet are to scale.</p>}
    </div>
  );
}

export function ObjectPanel() {
  const cat = useCatalog();
  const selected = useStore((s) => s.selected);
  const favorites = useStore((s) => s.favorites);
  const multi = useStore((s) => s.multi);
  const track = useStore((s) => s.track);
  const layers = useStore((s) => s.layers);
  const path = usePathname();
  const codes = useCodes();
  const [copied, setCopied] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [nearby, setNearby] = useState(false);
  useEffect(() => {
    setNearby(false);
    setCollapsed(false);
  }, [selected]);
  if (!cat || selected === null) return null;
  const i = cat.indexOf(selected);
  if (i < 0) return null;
  const c = cat.cols;
  const color = useStore.getState().colors[c.cat[i]];
  const fav = favorites.includes(selected);
  // The ISS page has its own dedicated panel.
  if (path.startsWith("/iss") && (selected === 25544 || selected === 48274)) return null;

  return (
    <aside data-occlude="bottom" className={cn("panel pointer-events-auto fixed z-30 flex flex-col", "inset-x-2 bottom-[calc(var(--tb,8rem)+0.5rem)] max-h-[46vh] sm:inset-x-auto sm:bottom-auto sm:right-3 sm:top-[4.25rem] sm:max-h-[calc(100vh-var(--tb,9.75rem)-5rem)] sm:w-[23rem]")} aria-label={`Selected object: ${c.name[i]}`}>
      <header className="flex items-start gap-3 px-4 pb-3 pt-3.5">
        <span className="mt-[7px] h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
        <div className="min-w-0 flex-1">
          <p className="hud !text-[11px]" style={{ color }}>
            {CATEGORIES[c.cat[i]].label}
          </p>
          <h2 className="display truncate text-[19px] leading-tight text-white">{c.name[i]}</h2>
          <p className="num mt-0.5 text-[11px] text-silver">
            NORAD {c.id[i]}{c.cospar[i] ? `, COSPAR ${c.cospar[i]}` : ""}
          </p>
        </div>
        <button type="button" className={cn("p-1", fav ? "text-amber" : "text-dim hover:text-white")} aria-pressed={fav} aria-label={fav ? "Remove from observation station" : "Save to observation station"} title="Save to My Observation Station" onClick={() => toggleFavorite(selected)}>
          <Star size={16} fill={fav ? "currentColor" : "none"} />
        </button>
        <button type="button" className="p-1 text-dim hover:text-white sm:hidden" aria-label={collapsed ? "Expand" : "Collapse"} onClick={() => setCollapsed((v) => !v)}>
          {collapsed ? "▴" : "▾"}
        </button>
        <button type="button" className="p-1 text-dim hover:text-white" aria-label="Close" onClick={() => select(null)}>
          <X size={16} />
        </button>
      </header>
      {!collapsed && (
        <div className="min-h-0 flex-1 overflow-y-auto scroll-thin">
          <div className="flex flex-wrap gap-1 px-4 pb-3">
            <button type="button" className="btn btn-sm" onClick={() => (fly({ kind: "object", id: selected }), sound.whoosh(1))}>
              <Crosshair size={12} /> Focus
            </button>
            <button type="button" className="btn btn-sm" aria-pressed={multi.includes(selected)} title="Add to multi-satellite comparison" onClick={() => useStore.setState((s) => ({ multi: s.multi.includes(selected) ? s.multi.filter((x) => x !== selected) : [...s.multi, selected].slice(-8) }))}>
              <GitCompareArrows size={12} /> {multi.includes(selected) ? "Comparing" : "Compare"}
            </button>
            <button type="button" className="btn btn-sm" aria-pressed={nearby} onClick={() => setNearby((v) => !v)}>
              <Radar size={12} /> Nearby
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                void navigator.clipboard?.writeText(shareUrl()).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1600);
                });
              }}
            >
              <Link2 size={12} /> {copied ? "Copied" : "Share"}
            </button>
          </div>
          <Section title="Camera">
            <FollowControls id={selected} />
          </Section>
          <Section title="Position now" badge={<span className="chip !text-[11px]">SGP4 estimate</span>}>
            <Telemetry index={i} />
          </Section>
          <Section title="Trajectory">
            <div className="flex flex-wrap gap-1">
              {(
                [
                  ["15 min", 15, 15],
                  ["1 hour", 60, 60],
                  ["1 orbit", cat.period[i] / 2, cat.period[i]],
                  ["Full", cat.period[i], cat.period[i] * 1.5],
                  ["Next 15 m", 0, 15],
                  ["Last hour", 60, 2],
                ] as const
              ).map(([l, p, f]) => (
                <button key={l} type="button" className="btn btn-sm" aria-pressed={Math.abs(track.past - p) < 0.5 && Math.abs(track.future - f) < 0.5} onClick={() => useStore.setState({ track: { past: p, future: f } })}>
                  {l}
                </button>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
              {(
                [
                  ["groundTrack", "Ground track"],
                  ["footprint", "Coverage footprint"],
                ] as const
              ).map(([k, l]) => (
                <label key={k} className="flex items-center gap-1.5 text-[11.5px] text-silver">
                  <input type="checkbox" className="accent-cyan" checked={layers[k]} onChange={(e) => setLayers({ [k]: e.target.checked })} /> {l}
                </label>
              ))}
            </div>
            <p className="mt-1.5 text-[10.5px] text-dim">Past path fades behind the object; the bright, flowing line is the predicted path. Markers on the ground track are ascending equator crossings.</p>
          </Section>
          {nearby && (
            <Section title="Proximity (geometric)">
              <ProximityList index={i} />
            </Section>
          )}
          <MissionNote id={selected} cospar={c.cospar[i]} />
          <ObjectFacts index={i} codes={codes} />
          <div className="flex gap-2 px-4 pb-4 pt-1">
            <Link href={`/passes?sat=${selected}`} className="btn btn-sm">
              <Eye size={12} /> Passes over me
            </Link>
            <Link href={`/database?id=${selected}`} className="btn btn-sm">
              <Navigation size={12} /> Dossier
            </Link>
          </div>
        </div>
      )}
    </aside>
  );
}
