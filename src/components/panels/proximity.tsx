"use client";

import { useEffect, useState } from "react";
import { engine, type NearestRow, type ProximityRow } from "@/lib/orbit/engine";
import { useCatalog } from "@/lib/hooks/use-orbital";
import { clock, select, simNow, useStore } from "@/state/store";
import { fmtNum, fmtUtc } from "@/lib/format";
import { cn } from "@/lib/cn";

/**
 * Two views of "what is near this object":
 *  - Now: straight-line distance to every object at the simulated instant (SGP4 for all).
 *  - Next hours: a screening of the catalogue for close approaches (two-body between 20-minute SGP4
 *    refits, linear closest approach within 15 s steps, then refined with SGP4).
 * Both are geometric. Neither is a collision probability or an operational assessment.
 */
export function ProximityList({ index }: { index: number }) {
  const cat = useCatalog()!;
  const [mode, setMode] = useState<"now" | "ahead">("now");
  const [hours, setHours] = useState(6);
  const [rows, setRows] = useState<(NearestRow | ProximityRow)[] | null>(null);
  const [screened, setScreened] = useState(0);
  const [busy, setBusy] = useState(false);
  const [at, setAt] = useState(0);

  useEffect(() => {
    let off = false;
    setBusy(true);
    setRows(null);
    const t = simNow();
    setAt(t);
    const p = mode === "now" ? engine.nearest(index, t, 10).then((r) => ({ rows: r, screened: 0 })) : engine.proximity(index, t, hours);
    void p.then((r) => {
      if (off) return;
      setRows(r?.rows ?? []);
      setScreened(r?.screened ?? 0);
      setBusy(false);
    });
    return () => {
      off = true;
    };
  }, [index, mode, hours]);

  return (
    <div>
      <div className="flex flex-wrap gap-1">
        <button type="button" className="btn btn-sm" aria-pressed={mode === "now"} onClick={() => setMode("now")}>
          Closest now
        </button>
        {[6, 24].map((h) => (
          <button key={h} type="button" className="btn btn-sm" aria-pressed={mode === "ahead" && hours === h} onClick={() => (setMode("ahead"), setHours(h))}>
            Next {h} h
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-[10.5px] leading-snug text-dim">
        {mode === "now" ? `Distances at ${fmtUtc(at)} UTC (simulated time), from SGP4.` : `Geometric screening of ${screened ? fmtNum(screened) : "overlapping"} objects whose altitude ranges overlap, from ${fmtUtc(at)} UTC.`} Public elements carry kilometre-level errors, so this is proximity, not collision risk.
      </p>
      <div className="mt-2">
        {busy && <p className="blink font-mono text-[11px] text-cyan">Propagating…</p>}
        {rows?.length === 0 && !busy && <p className="text-[11.5px] text-silver">No objects found within the screening window.</p>}
        {rows?.map((r) => {
          const j = cat.indexOf(r.id);
          if (j < 0) return null;
          const tca = "tca" in r ? r.tca : null;
          return (
            <div key={r.id} className="row-hover flex items-center gap-2 py-1 pl-2">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: useStore.getState().colors[cat.cols.cat[j]] }} />
              <button type="button" className="min-w-0 flex-1 truncate text-left text-[12px] text-white hover:text-cyan" onClick={() => select(r.id, { fly: true })}>
                {cat.cols.name[j]}
              </button>
              <span className={cn("num text-[11.5px]", r.range < 5 ? "text-amber" : "text-silver")}>{r.range < 10 ? fmtNum(r.range, 2) : fmtNum(r.range, 0)} km</span>
              {tca && (
                <button
                  type="button"
                  className="num text-[11px] text-blue hover:text-cyan"
                  title="Show both objects at the moment of closest approach"
                  onClick={() => {
                    useStore.setState({ encounter: { a: cat.cols.id[index], b: r.id, tca, range: r.range } });
                    clock.pause();
                    clock.jump(tca - 120_000);
                    clock.setRate(10);
                    clock.play();
                  }}
                >
                  {fmtUtc(tca).slice(11, 16)}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
