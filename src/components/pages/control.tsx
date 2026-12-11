"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { useCatalog, useNow, useSelectedState, useSimTime } from "@/lib/hooks/use-orbital";
import { clock, isLive, select, useStore } from "@/state/store";
import { CAT, CATEGORIES, CSS_ID, ISS_ID } from "@/lib/catalog/schema";
import { REGIMES } from "@/lib/catalog/catalog";
import type { ConjunctionsFile } from "@/lib/catalog/socrates";
import { loadLaunches, type Launch } from "@/lib/catalog/stats";
import { engine } from "@/lib/orbit/engine";
import type { Pass } from "@/lib/orbit/passes";
import { compass } from "@/lib/orbit/passes";
import { elementAgeDays } from "@/lib/orbit/sgp4";
import { fmtAge, fmtCountdown, fmtLat, fmtLon, fmtNum, fmtTime, fmtUtc } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useRouteMode } from "@/components/shell/use-route-mode";
import { SoundButton } from "@/components/shell/top-bar";
import { REGIME_LABEL } from "@/components/panels/object-panel";
import { Logo } from "@/components/shell/logo";
import { nextShadowChange } from "./iss";

type Event = { key: string; at: number; title: string; detail: string; tone: string; onSelect?: () => void };

const TOUR = [ISS_ID, CSS_ID, 20580, 49260, 5];

function Panel({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("panel pointer-events-auto p-4", className)}>
      <h2 className="mb-2.5 text-[12.5px] text-silver">{title}</h2>
      {children}
    </section>
  );
}

function useEvents() {
  const cat = useCatalog();
  const observer = useStore((s) => s.observer);
  const t = useSimTime(0.5);
  const [conj, setConj] = useState<ConjunctionsFile | null>(null);
  const [pass, setPass] = useState<Pass | null>(null);
  useEffect(() => {
    fetch("/api/conjunctions")
      .then((r) => (r.ok ? r.json() : fetch("/data/conjunctions.json").then((x) => x.json())))
      .then(setConj, () => {});
  }, []);
  const bucket = Math.floor(t / 60_000);
  useEffect(() => {
    if (!cat || !observer || !engine.ready) return;
    const i = cat.indexOf(ISS_ID);
    if (i < 0) return;
    void engine.passes(i, observer, bucket * 60_000, 3, 4).then((p) => setPass(p.find((x) => x.set > bucket * 60_000) ?? null));
  }, [cat, observer, bucket]);

  return useMemo(() => {
    const out: Event[] = [];
    if (!cat) return out;
    for (const [id, name] of [
      [ISS_ID, "ISS"],
      [CSS_ID, "Tiangong"],
    ] as const) {
      const i = cat.indexOf(id);
      const rec = i >= 0 ? cat.satrec(i) : null;
      const s = rec ? nextShadowChange(rec, bucket * 60_000) : null;
      if (s) out.push({ key: `sh-${id}`, at: s.at, title: `${name} ${s.entering ? "enters Earth's shadow" : "comes out into sunlight"}`, detail: s.entering ? "Orbital sunset" : "Orbital sunrise", tone: s.entering ? "bg-dim" : "bg-silver", onSelect: () => select(id, { fly: true }) });
    }
    if (pass && observer)
      out.push({ key: "pass", at: pass.rise, title: `ISS rises over ${observer.name}`, detail: `${Math.round(pass.maxEl)}° up at best, from the ${compass(pass.riseAz)}${pass.kind === "visible" ? ", visible to the eye" : ""}`, tone: "bg-white", onSelect: () => select(ISS_ID, { fly: true }) });
    for (const e of (conj?.rows ?? []).filter((r) => r.tca > bucket * 60_000 && r.tca < bucket * 60_000 + 86_400_000).sort((a, b) => a.range - b.range).slice(0, 5))
      out.push({
        key: `c-${e.a}-${e.b}-${e.tca}`,
        at: e.tca,
        title: `${e.aName.replace(/\s*\[.\]$/, "")} and ${e.bName.replace(/\s*\[.\]$/, "")}`,
        detail: `Predicted to pass ${e.range < 1 ? `${fmtNum(e.range * 1000)} m` : `${fmtNum(e.range, 2)} km`} apart at ${fmtNum(e.speed, 1)} km/s`,
        tone: "bg-silver",
        onSelect: cat.indexOf(e.a) >= 0 ? () => (useStore.setState({ encounter: { a: e.a, b: e.b, tca: e.tca, range: e.range } }), select(e.a, { fly: true })) : undefined,
      });
    return out.sort((a, b) => a.at - b.at);
  }, [cat, conj, pass, observer, bucket]);
}

export function ControlPage() {
  const cat = useCatalog();
  const now = useNow(1);
  const t = useSimTime(1);
  const sim = useStore((s) => s.sim);
  const selected = useStore((s) => s.selected);
  const s = useSelectedState(2);
  const events = useEvents();
  const [tour, setTour] = useState(false);
  const [launches, setLaunches] = useState<Launch[]>([]);
  useRouteMode("control");
  useEffect(() => {
    loadLaunches().then((d) => setLaunches(d.launches.slice(-5).reverse()), () => {});
    return () => void useStore.setState({ encounter: null });
  }, []);
  useEffect(() => {
    if (!tour) return;
    let k = 0;
    const step = () => select(TOUR[k++ % TOUR.length], { fly: true });
    step();
    const id = setInterval(step, 18_000);
    return () => clearInterval(id);
  }, [tour]);

  const counts = useMemo(() => {
    const r = REGIMES.map(() => 0);
    const c = CATEGORIES.map(() => 0);
    if (cat) for (let i = 0; i < cat.n; i++) {
      r[cat.regime[i]]++;
      c[cat.cols.cat[i]]++;
    }
    return { r, c };
  }, [cat]);
  const active = cat ? counts.c.reduce((n, v, k) => n + (k === CAT.debris || k === CAT.rocket || k === CAT.inactive ? 0 : v), 0) : 0;
  const live = isLive(sim);
  const sel = cat && selected !== null ? cat.indexOf(selected) : -1;

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col p-3 sm:p-4">
      <header className="pointer-events-auto flex items-center gap-4">
        <Logo />
        <h1 className="display text-[17px] text-white">Control room</h1>
        <div className="ml-auto flex items-center gap-4">
          <div className="text-right">
            <p className="num text-[22px] font-[300] leading-none text-white">{now ? fmtTime(now) : "--:--:--"}</p>
            <p className="text-[11.5px] text-dim">UTC, wall clock</p>
          </div>
          <SoundButton />
          <Link href="/" className="btn btn-sm" aria-label="Leave the control room">
            <X size={14} /> Leave
          </Link>
        </div>
      </header>

      <div className="mt-4 grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[18rem_1fr_22rem]">
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto scroll-thin">
          <Panel title="In orbit now">
            <p className="num text-[34px] font-[250] leading-none text-white">{fmtNum(cat?.n ?? 0)}</p>
            <p className="mt-1 text-[12px] text-dim">objects with public orbits, {fmtNum(active)} of them working payloads</p>
            <div className="mt-3 space-y-1.5">
              {REGIMES.map((r, k) => (
                <div key={r}>
                  <div className="flex justify-between text-[12px]">
                    <span className="text-silver">{REGIME_LABEL[r]}</span>
                    <span className="num text-white">{fmtNum(counts.r[k])}</span>
                  </div>
                  <div className="mt-0.5 h-[3px] rounded-full bg-white/[0.06]">
                    <div className="h-full rounded-full bg-silver/60" style={{ width: `${cat ? (counts.r[k] / cat.n) * 100 : 0}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </Panel>
          <Panel title="By kind">
            <div className="space-y-1">
              {CATEGORIES.map((c, k) =>
                counts.c[k] ? (
                  <div key={c.id} className="flex items-center gap-2 text-[12px]">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: c.color }} />
                    <span className="flex-1 truncate text-silver">{c.label}</span>
                    <span className="num text-white">{fmtNum(counts.c[k])}</span>
                  </div>
                ) : null,
              )}
            </div>
          </Panel>
          <Panel title="Data">
            <div className="space-y-1 text-[12px]">
              <div className="flex justify-between">
                <span className="text-silver">Elements</span>
                <span className="text-white">{cat?.live.state === "live" ? `CelesTrak, ${fmtAge(Date.now() - Date.parse(cat.live.fetchedAt ?? ""))}` : "Saved snapshot"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-silver">Typical element age</span>
                <span className="num text-white">{cat ? `${elementAgeDays(cat.medianEpoch(), t).toFixed(1)} days` : "—"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-silver">Positions recomputed in</span>
                <span className="num text-white">{engine.stats.refMs ? `${fmtNum(engine.stats.refMs)} ms` : "—"}</span>
              </div>
            </div>
          </Panel>
        </div>

        <div className="hidden lg:block" />

        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto scroll-thin">
          <Panel title="Next 24 hours">
            {events.length === 0 && <p className="text-[12.5px] text-silver">Computing…</p>}
            <ol className="space-y-2.5">
              {events.slice(0, 9).map((e) => (
                <li key={e.key}>
                  <button type="button" className="row-hover grid w-full grid-cols-[3.6rem_1fr] gap-2 px-1.5 py-1 text-left" onClick={e.onSelect} disabled={!e.onSelect}>
                    <span className="num pt-0.5 text-[12.5px] text-white">{e.at > t ? fmtCountdown(e.at - t) : "now"}</span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-[12.5px] text-white">
                        <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", e.tone)} />
                        <span className="truncate">{e.title}</span>
                      </span>
                      <span className="block text-[11.5px] leading-snug text-dim">{e.detail}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            <p className="mt-2 text-[11px] leading-snug text-dim">Shadow crossings and passes are computed here with SGP4; close approaches come from CelesTrak SOCRATES.{!useStore.getState().observer && " Set a location on the Passes page to see ISS passes here."}</p>
          </Panel>
          <Panel title="Latest launches">
            <ul className="space-y-1.5">
              {launches.map((l) => (
                <li key={l.id} className="text-[12px]">
                  <span className="num text-dim">{l.date}</span> <span className="text-white">{l.payloads[0] ?? l.id}</span>
                  {l.payloads.length > 1 && <span className="text-dim"> and {l.payloads.length - 1} more</span>}
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>

      <footer className="pointer-events-auto mt-3 flex flex-wrap items-center gap-3">
        <div className="panel flex flex-1 flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5">
          {sel >= 0 && s ? (
            <>
              <span className="text-[13px] text-white">{cat!.cols.name[sel]}</span>
              <span className="num text-[12.5px] text-silver">{fmtNum(s.alt, 0)} km</span>
              <span className="num text-[12.5px] text-silver">{fmtNum(s.speed, 2)} km/s</span>
              <span className="num text-[12.5px] text-silver">
                {fmtLat(s.lat, 1)}, {fmtLon(s.lon, 1)}
              </span>
            </>
          ) : (
            <span className="text-[12.5px] text-silver">Select any object on the globe to track it here.</span>
          )}
          <button type="button" className="btn btn-sm ml-auto" aria-pressed={tour} onClick={() => setTour((v) => !v)}>
            {tour ? "Stop the tour" : "Tour notable objects"}
          </button>
        </div>
        <div className="panel flex items-center gap-2 px-3 py-2">
          <span className={cn("text-[12px]", live ? "text-silver" : "text-amber")}>{live ? "Live" : `Simulated ${fmtUtc(t, false)}`}</span>
          {[1, 60, 1000].map((r) => (
            <button key={r} type="button" className="btn btn-sm" aria-pressed={sim.rate === r && sim.playing} onClick={() => (r === 1 ? clock.live() : (clock.setRate(r), clock.play()))}>
              {r === 1 ? "Real time" : `${fmtNum(r)}×`}
            </button>
          ))}
        </div>
      </footer>
    </div>
  );
}
