"use client";

import { useEffect, useMemo, useState } from "react";
import { useCatalog, useSimTime } from "@/lib/hooks/use-orbital";
import { clock, fly, select, useStore } from "@/state/store";
import { CAT } from "@/lib/catalog/schema";
import type { ConjunctionsFile, Encounter } from "@/lib/catalog/socrates";
import { fmtAge, fmtCountdown, fmtNum, fmtUtc } from "@/lib/format";
import { cn } from "@/lib/cn";
import { sound } from "@/lib/sound";
import { useRouteMode } from "@/components/shell/use-route-mode";
import { ProximityList } from "@/components/panels/proximity";
import { Block, Dock, Note, Segmented, Source } from "./dock";

type Sort = "range" | "soon" | "prob";
type Filter = "all" | "active" | "debris";

const clean = (n: string) => n.replace(/\s*\[[+\-PBSXD?]\]\s*$/, "");

function useConjunctions() {
  const [data, setData] = useState<(ConjunctionsFile & { source: "live" | "snapshot" }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    fetch("/api/conjunctions")
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return { ...((await r.json()) as ConjunctionsFile), source: "live" as const };
      })
      .catch(async () => {
        const r = await fetch("/data/conjunctions.json");
        if (!r.ok) throw new Error("no data");
        return { ...((await r.json()) as ConjunctionsFile), source: "snapshot" as const };
      })
      .then((d) => !off && setData(d))
      .catch((e: Error) => !off && setError(e.message));
    return () => {
      off = true;
    };
  }, []);
  return { data, error };
}

/** Percent with enough digits to show the first two significant figures: 0.036%, 1.7%. */
function fmtProb(p: number) {
  const pct = p * 100;
  const digits = pct >= 1 ? 1 : Math.min(6, 1 - Math.floor(Math.log10(pct)));
  return `${pct.toFixed(digits)}%`;
}

export function ConjunctionsPage() {
  const cat = useCatalog();
  const { data, error } = useConjunctions();
  const encounter = useStore((s) => s.encounter);
  const selected = useStore((s) => s.selected);
  const [sort, setSort] = useState<Sort>("soon");
  const [filter, setFilter] = useState<Filter>("all");
  const now = useSimTime(1);
  useRouteMode("explore");
  useEffect(() => {
    useStore.setState({ introDone: true });
    return () => useStore.setState({ encounter: null });
  }, []);

  const rows = useMemo(() => {
    if (!data) return [];
    const kind = (id: number) => (cat ? cat.cols.cat[cat.indexOf(id)] : undefined);
    let r = data.rows.filter((e) => e.tca > Date.now() - 3600_000);
    if (filter === "active") r = r.filter((e) => /\[\+\]|\[P\]|\[B\]|\[S\]|\[X\]/.test(e.aName) || /\[\+\]|\[P\]|\[B\]|\[S\]|\[X\]/.test(e.bName));
    if (filter === "debris") r = r.filter((e) => kind(e.a) === CAT.debris || kind(e.b) === CAT.debris);
    r = [...r].sort((x, y) => (sort === "range" ? x.range - y.range : sort === "prob" ? y.maxProb - x.maxProb : x.tca - y.tca));
    return r.slice(0, 60);
  }, [data, filter, sort, cat]);

  const view = (e: Encounter) => {
    if (!cat) return;
    sound.select();
    useStore.setState({ encounter: { a: e.a, b: e.b, tca: e.tca, range: e.range }, multi: [] });
    clock.jump(e.tca - 90_000);
    clock.setRate(1);
    clock.play();
    select(e.a, { fly: true });
  };

  return (
    <Dock title="Close approaches" lead="Pairs of cataloged objects predicted to pass close to each other in the next week." wide>
      <Block>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            label="Sort"
            value={sort}
            onChange={setSort}
            options={[
              { k: "soon", label: "Soonest" },
              { k: "range", label: "Closest" },
              { k: "prob", label: "Highest probability" },
            ]}
          />
          <Segmented
            label="Filter"
            value={filter}
            onChange={setFilter}
            options={[
              { k: "all", label: "All" },
              { k: "active", label: "A working satellite" },
              { k: "debris", label: "Debris" },
            ]}
          />
        </div>
        {data && (
          <Note className="mt-2">
            {data.source === "live" ? "From CelesTrak SOCRATES" : "From the SOCRATES report saved when Orbital's data was built"}, retrieved {data.fetchedAt ? fmtAge(Date.now() - Date.parse(data.fetchedAt)) : "recently"}. The {fmtNum(data.rows.length)} closest approaches in the report.
          </Note>
        )}
      </Block>
      {encounter && cat && (
        <Block title="At closest approach">
          <p className="num text-[13px] text-white">
            {encounter.tca > now ? <>In {fmtCountdown(encounter.tca - now)} of simulated time</> : Math.abs(encounter.tca - now) < 60_000 ? "Now" : "Passed"}
          </p>
          <div className="mt-2 flex flex-wrap gap-1">
            <button type="button" className="btn btn-sm" onClick={() => (clock.jump(encounter.tca), clock.pause(), fly({ kind: "object", id: encounter.a, distance: 1.2 }))}>
              Freeze at closest approach
            </button>
            <button type="button" className="btn btn-sm" onClick={() => (clock.jump(encounter.tca - 120_000), clock.setRate(10), clock.play())}>
              Replay at 10×
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => (useStore.setState({ encounter: null }), clock.live())}>
              Back to now
            </button>
          </div>
          <Note className="mt-2">The blue line is the first object&apos;s path and the amber line the second&apos;s. At these distances the markers overlap: they are drawn far larger than the objects.</Note>
        </Block>
      )}
      <div className="px-2 pb-2">
        {error && <p className="px-2 py-3 text-[12.5px] text-amber">Couldn&apos;t load close approaches ({error}). Check your connection and reload.</p>}
        {!data && !error && <p className="blink px-2 py-3 text-[12.5px] text-silver">Loading…</p>}
        {data && rows.length === 0 && <p className="px-2 py-3 text-[12.5px] text-silver">No upcoming approaches match this filter.</p>}
        {rows.map((e) => {
          const on = encounter?.a === e.a && encounter?.b === e.b && Math.abs(encounter.tca - e.tca) < 1000;
          const inCat = cat ? cat.indexOf(e.a) >= 0 && cat.indexOf(e.b) >= 0 : false;
          return (
            <button key={`${e.a}-${e.b}-${e.tca}`} type="button" disabled={!inCat} className={cn("row-hover block w-full px-2 py-2 text-left disabled:opacity-50", on && "bg-white/[0.06]")} aria-current={on} onClick={() => view(e)} title={inCat ? "Show both objects at closest approach" : "One of these objects has no public elements in Orbital's catalogue"}>
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-[13px] text-white">
                  {clean(e.aName)} <span className="text-dim">and</span> {clean(e.bName)}
                </span>
                <span className={"num shrink-0 text-[13px] text-white"}>{e.range < 1 ? `${fmtNum(e.range * 1000)} m` : `${fmtNum(e.range, 2)} km`}</span>
              </span>
              <span className="num mt-0.5 flex justify-between gap-3 text-[11.5px] text-dim">
                <span>
                  {fmtUtc(e.tca, false)} UTC, {fmtNum(e.speed, 1)} km/s apart
                </span>
                <span>{e.maxProb >= 1e-6 ? `max ${fmtProb(e.maxProb)}` : ""}</span>
              </span>
            </button>
          );
        })}
      </div>
      {selected !== null && cat && cat.indexOf(selected) >= 0 && (
        <Block title={`Near ${cat.cols.name[cat.indexOf(selected)]}`}>
          <ProximityList index={cat.indexOf(selected)} />
        </Block>
      )}
      <Block title="Three kinds of 'close'">
        <ul className="space-y-2 text-[12.5px] leading-relaxed text-silver">
          <li>
            <span className="text-white">Geometric proximity.</span> Orbital&apos;s own screening, in every object&apos;s panel under Nearby. It finds objects that come near each other using public elements. Errors are often kilometres.
          </li>
          <li>
            <span className="text-white">Catalogue predictions.</span> The list above. CelesTrak&apos;s SOCRATES screens the whole public catalogue a few times a day. Its probability is a maximum: it assumes the uncertainty that makes a collision most likely.
          </li>
          <li>
            <span className="text-white">Official assessments.</span> Operators get conjunction warnings from military and commercial tracking with precise orbits and real uncertainties. Those aren&apos;t public, and they are what decides whether a satellite moves.
          </li>
        </ul>
        <div className="mt-2">
          <Source href="https://celestrak.org/SOCRATES/">CelesTrak SOCRATES</Source>
        </div>
      </Block>
    </Dock>
  );
}
