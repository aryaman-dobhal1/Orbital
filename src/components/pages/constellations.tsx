"use client";

import { useMemo, useState } from "react";
import { useCatalog } from "@/lib/hooks/use-orbital";
import { fly, select, useStore } from "@/state/store";
import { CONSTELLATIONS, GROUPS } from "@/lib/catalog/schema";
import { fmtNum } from "@/lib/format";
import { cn } from "@/lib/cn";
import { sound } from "@/lib/sound";
import { useRouteMode } from "@/components/shell/use-route-mode";
import { Block, Dock, Figure, Note } from "./dock";

type Summary = {
  group: string;
  members: number[];
  /** Orbital shells: inclination and altitude clusters, largest first. */
  shells: { inc: number; alt: number; n: number }[];
  byYear: Map<number, number>;
  first: number;
  last: number;
  medianAlt: number;
};

export function ConstellationsPage() {
  const cat = useCatalog();
  const h = useStore((s) => s.highlight);
  const [open, setOpen] = useState<string | null>(null);
  useRouteMode("explore");

  const summaries = useMemo(() => {
    const out = new Map<string, Summary>();
    if (!cat) return out;
    for (const c of CONSTELLATIONS) {
      const gi = GROUPS.findIndex((g) => g.key === c.group);
      const members: number[] = [];
      for (let i = 0; i < cat.n; i++) if (cat.cols.groups[i].includes(gi)) members.push(i);
      const shells = new Map<string, { inc: number; alt: number; n: number }>();
      const byYear = new Map<number, number>();
      const alts: number[] = [];
      for (const i of members) {
        const alt = (cat.perigee[i] + cat.apogee[i]) / 2;
        alts.push(alt);
        // Round to 1° and 25 km (100 km above LEO) so the operator's planned shells show up as clusters.
        const step = alt > 2000 ? 500 : 25;
        const key = `${Math.round(cat.cols.inc[i])}:${Math.round(alt / step) * step}`;
        const s = shells.get(key) ?? { inc: Math.round(cat.cols.inc[i]), alt: Math.round(alt / step) * step, n: 0 };
        s.n++;
        shells.set(key, s);
        const y = cat.launchYear[i];
        if (y) byYear.set(y, (byYear.get(y) ?? 0) + 1);
      }
      alts.sort((a, b) => a - b);
      const years = [...byYear.keys()];
      out.set(c.group, {
        group: c.group,
        members,
        shells: [...shells.values()].sort((a, b) => b.n - a.n).filter((s) => s.n >= Math.max(3, members.length * 0.02)).slice(0, 5),
        byYear,
        first: years.length ? Math.min(...years) : 0,
        last: years.length ? Math.max(...years) : 0,
        medianAlt: alts[Math.floor(alts.length / 2)] ?? 0,
      });
    }
    return out;
  }, [cat]);

  const show = (c: (typeof CONSTELLATIONS)[number]) => {
    const s = summaries.get(c.group);
    if (!cat || !s) return;
    sound.tick();
    if (h?.label === c.label) {
      useStore.setState({ highlight: null });
      setOpen(null);
      return;
    }
    setOpen(c.group);
    useStore.setState({ highlight: { label: c.label, ids: s.members.map((i) => cat.cols.id[i]), dimOthers: true } });
    fly({ kind: "home", distance: s.medianAlt > 30000 ? 26 : s.medianAlt > 5000 ? 14 : 3.4 }, 1.4);
  };

  return (
    <Dock title="Constellations" lead="Fleets of satellites working together. Choose one to light it up on the globe." wide>
      <div className="px-2">
        {CONSTELLATIONS.map((c) => {
          const s = summaries.get(c.group);
          const on = h?.label === c.label;
          return (
            <div key={c.group} className={cn("rounded-[10px]", on && "bg-white/[0.04]")}>
              <button type="button" className="row-hover flex w-full items-baseline justify-between gap-3 px-2 py-2.5 text-left" aria-pressed={on} onClick={() => show(c)}>
                <span className="min-w-0">
                  <span className="block text-[14px] text-white/90">{c.label}</span>
                  <span className="block truncate text-[12px] text-dim">
                    {c.purpose}, {c.operator}
                  </span>
                </span>
                <span className="num shrink-0 text-[14px] text-silver">{s ? fmtNum(s.members.length) : "…"}</span>
              </button>
              {on && open === c.group && s && cat && <Detail s={s} />}
            </div>
          );
        })}
      </div>
      <Block className="mt-2">
        <Note>Counts are objects CelesTrak lists in each constellation&apos;s group today, so they include spares and satellites still raising their orbits, and leave out ones that have re-entered. Shells are clusters of similar inclination and altitude in the current elements.</Note>
      </Block>
    </Dock>
  );
}

function Detail({ s }: { s: Summary }) {
  const cat = useCatalog()!;
  const years = [];
  for (let y = s.first; y <= s.last; y++) years.push(y);
  const max = Math.max(1, ...s.byYear.values());
  return (
    <div className="px-2 pb-3">
      <div className="grid grid-cols-2 gap-3">
        <Figure small value={`${fmtNum(s.medianAlt)} km`} label="typical altitude" />
        <Figure small value={s.first ? `${s.first}–${s.last}` : "—"} label="launch years of today's fleet" />
      </div>
      {years.length > 1 && (
        <div className="mt-3">
          <div className="flex h-12 items-end gap-[2px]" aria-label="Satellites still in orbit, by launch year">
            {years.map((y) => (
              <div key={y} className="flex-1 rounded-[1px] bg-blue/70" style={{ height: `${Math.max(2, ((s.byYear.get(y) ?? 0) / max) * 100)}%` }} title={`${y}: ${s.byYear.get(y) ?? 0}`} />
            ))}
          </div>
          <div className="num mt-1 flex justify-between text-[11px] text-dim">
            <span>{s.first}</span>
            <span>still in orbit, by launch year</span>
            <span>{s.last}</span>
          </div>
        </div>
      )}
      {s.shells.length > 0 && (
        <table className="mt-3 w-full text-[12px]">
          <thead>
            <tr className="text-left text-dim">
              <th className="pb-1 font-normal">Shell</th>
              <th className="pb-1 text-right font-normal">Satellites</th>
            </tr>
          </thead>
          <tbody>
            {s.shells.map((sh) => (
              <tr key={`${sh.inc}:${sh.alt}`} className="border-t border-line">
                <td className="num py-1 text-white">
                  {fmtNum(sh.alt)} km, {sh.inc}°
                </td>
                <td className="num py-1 text-right text-silver">{fmtNum(sh.n)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <button type="button" className="btn btn-sm mt-3" onClick={() => select(cat.cols.id[s.members[0]], { fly: true })}>
        Show one: {cat.cols.name[s.members[0]]}
      </button>
    </div>
  );
}
