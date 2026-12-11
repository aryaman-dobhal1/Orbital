"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { scaleBand, scaleLinear } from "d3-scale";
import { area, line, stack } from "d3-shape";
import { useCatalog } from "@/lib/hooks/use-orbital";
import { DEFAULT_ALT, DEFAULT_FILTERS, fly, setFilters, useStore } from "@/state/store";
import { loadStats, type Stats, type TypeCounts } from "@/lib/catalog/stats";
import { useCodes } from "@/components/panels/object-panel";
import { fmtNum } from "@/lib/format";
import { cn } from "@/lib/cn";
import { sound } from "@/lib/sound";
import { useRouteMode } from "@/components/shell/use-route-mode";
import { Block, Dock, Note, Segmented } from "./dock";

/* Chart palette: the object-type hues stepped into the dark-surface lightness band (validated for
   colour-blind separation in this order). The globe keeps its brighter marker colours. */
const KEYS = ["PAY", "R/B", "DEB", "UNK"] as const;
type Key = (typeof KEYS)[number];
const COLOR: Record<Key, string> = { PAY: "#2196D3", "R/B": "#CC8722", DEB: "#E0364D", UNK: "#8468D8" };
const LABEL: Record<Key, string> = { PAY: "Payloads", "R/B": "Rocket bodies", DEB: "Debris", UNK: "Unknown" };
const total = (d: TypeCounts) => d.PAY + d["R/B"] + d.DEB + d.UNK;

/* ── Shared pieces ────────────────────────────────────────── */

type Tip = { x: number; y: number; title: string; rows: { color?: string; label: string; value: string }[] } | null;

function Tooltip({ tip }: { tip: Tip }) {
  if (!tip) return null;
  return (
    <div className="popover panel pointer-events-none absolute z-10 min-w-[9rem] px-3 py-2" style={{ left: tip.x, top: tip.y, transform: "translate(-50%, calc(-100% - 10px))" }}>
      <p className="num text-[11.5px] text-silver">{tip.title}</p>
      {tip.rows.map((r) => (
        <p key={r.label} className="mt-0.5 flex items-center gap-2 text-[12px]">
          {r.color && <span className="h-[2px] w-3 rounded" style={{ background: r.color }} />}
          <span className="num font-medium text-white">{r.value}</span>
          <span className="text-silver">{r.label}</span>
        </p>
      ))}
    </div>
  );
}

function Legend({ keys = KEYS }: { keys?: readonly Key[] }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-silver">
      {keys.map((k) => (
        <span key={k} className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-[2px]" style={{ background: COLOR[k] }} />
          {LABEL[k]}
        </span>
      ))}
    </div>
  );
}

/** Pointer position relative to a wrapper, plus the matching x in viewBox units. */
function usePointer(width: number) {
  const ref = useRef<HTMLDivElement>(null);
  const at = (e: React.PointerEvent | React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { px: e.clientX - r.left, py: e.clientY - r.top, vx: ((e.clientX - r.left) / r.width) * width, scale: r.width / width };
  };
  return { ref, at };
}

/* ── Population over time ─────────────────────────────────── */

type Scenario = "none" | "linear" | "compound";
const FUTURE_TO = 2035;

function PopulationChart({ stats, year, onYear }: { stats: Stats; year: number; onYear: (y: number) => void }) {
  const [tip, setTip] = useState<Tip>(null);
  const [scenario, setScenario] = useState<Scenario>("none");
  const W = 560;
  const H = 200;
  const M = { l: 40, r: 8, t: 8, b: 20 };
  const pop = stats.population;
  const last = pop.at(-1)!;
  const base = pop.find((p) => p.year === last.year - 5) ?? pop[0];
  // Two simple extrapolations of the last five years. Neither is a forecast.
  const future = useMemo(() => {
    if (scenario === "none") return [];
    const n0 = total(base);
    const n1 = total(last);
    const perYear = (n1 - n0) / 5;
    const rate = Math.pow(n1 / n0, 1 / 5);
    const out: { year: number; n: number }[] = [{ year: last.year, n: n1 }];
    for (let y = last.year + 1; y <= FUTURE_TO; y++) out.push({ year: y, n: scenario === "linear" ? n1 + perYear * (y - last.year) : n1 * Math.pow(rate, y - last.year) });
    return out;
  }, [scenario, base, last]);
  const x = scaleLinear()
    .domain([pop[0].year, scenario === "none" ? last.year : FUTURE_TO])
    .range([M.l, W - M.r]);
  const yMax = Math.max(total(last), ...future.map((f) => f.n));
  const y = scaleLinear().domain([0, yMax]).nice(4).range([H - M.b, M.t]);
  const series = stack<Stats["population"][number], Key>().keys(KEYS)(pop);
  const a = area<[number, number] & { data: Stats["population"][number] }>()
    .x((d) => x(d.data.year))
    .y0((d) => y(d[0]))
    .y1((d) => y(d[1]));
  const fl = line<{ year: number; n: number }>()
    .x((d) => x(d.year))
    .y((d) => y(d.n));
  const { ref, at } = usePointer(W);
  const yr = Math.min(last.year, Math.max(pop[0].year, year));
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <Legend />
        <Segmented
          label="Hypothetical future"
          value={scenario}
          onChange={setScenario}
          options={[
            { k: "none", label: "Today" },
            { k: "linear", label: "Same pace" },
            { k: "compound", label: "Same growth rate" },
          ]}
        />
      </div>
      <div
        ref={ref}
        className="relative"
        onPointerMove={(e) => {
          const p = at(e);
          const yy = Math.round(x.invert(p.vx));
          const d = pop.find((q) => q.year === yy);
          const f = future.find((q) => q.year === yy && q.year > last.year);
          if (d) setTip({ x: p.px, y: y(total(d)) * p.scale, title: String(yy), rows: [{ label: "in orbit", value: fmtNum(total(d)) }, ...KEYS.filter((k) => d[k] > 0).map((k) => ({ color: COLOR[k], label: LABEL[k].toLowerCase(), value: fmtNum(d[k]) }))] });
          else if (f) setTip({ x: p.px, y: y(f.n) * p.scale, title: `${yy}, hypothetical`, rows: [{ label: "if the trend held", value: `~${fmtNum(Math.round(f.n / 100) * 100)}` }] });
          else setTip(null);
        }}
        onPointerLeave={() => setTip(null)}
        onClick={(e) => {
          const yy = Math.round(x.invert(at(e).vx));
          if (yy >= pop[0].year && yy <= last.year) onYear(yy);
        }}
      >
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full cursor-crosshair" role="img" aria-label={`Cataloged objects in orbit at the end of each year, ${pop[0].year} to ${last.year}, stacked by type`}>
          {y.ticks(4).map((t) => (
            <g key={t}>
              <line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} stroke="rgb(234 244 255 / 0.06)" />
              <text x={M.l - 6} y={y(t) + 3.5} textAnchor="end" fontSize="10" fill="#5E6B7E">
                {t >= 1000 ? `${t / 1000}k` : t}
              </text>
            </g>
          ))}
          {series.map((s) => (
            <path key={s.key} d={a(s as never) ?? ""} fill={COLOR[s.key as Key]} fillOpacity={0.85} stroke="#080D17" strokeWidth={1} />
          ))}
          {future.length > 0 && (
            <>
              <rect x={x(last.year)} y={M.t} width={x(FUTURE_TO) - x(last.year)} height={H - M.b - M.t} fill="#A78BFA" fillOpacity={0.05} />
              <path d={fl(future) ?? ""} fill="none" stroke="#A78BFA" strokeWidth={2} strokeDasharray="5 4" />
              <text x={x(FUTURE_TO) - 4} y={y(future.at(-1)!.n) - 6} textAnchor="end" fontSize="10.5" fill="#A78BFA">
                hypothetical
              </text>
            </>
          )}
          <line x1={x(yr)} x2={x(yr)} y1={M.t} y2={H - M.b} stroke="#EAF4FF" strokeOpacity={0.7} />
          {x.ticks(6).map((t) => (
            <text key={t} x={x(t)} y={H - 5} textAnchor="middle" fontSize="10" fill="#5E6B7E">
              {t}
            </text>
          ))}
        </svg>
        <Tooltip tip={tip} />
      </div>
      {scenario !== "none" && (
        <Note className="mt-2 text-violet/90">
          Hypothetical, not a forecast. {scenario === "linear" ? "Adds the same number of objects each year as in the last five." : "Grows by the same percentage each year as in the last five."} Real numbers depend on launches, re-entries, collisions and regulation; filed plans for new constellations would add far more.
        </Note>
      )}
    </div>
  );
}

/* ── Histograms ───────────────────────────────────────────── */

function StackedBars({ bins, label, unit, selected, onPick, tickEvery }: { bins: ({ lo: number; hi: number } & TypeCounts)[]; label: string; unit: string; selected: (b: { lo: number; hi: number }) => boolean; onPick: (b: { lo: number; hi: number }) => void; tickEvery: number }) {
  const [tip, setTip] = useState<Tip>(null);
  const W = 560;
  const H = 150;
  const M = { l: 36, r: 4, t: 6, b: 18 };
  const x = scaleBand<number>()
    .domain(bins.map((b) => b.lo))
    .range([M.l, W - M.r])
    .paddingInner(0.12);
  const y = scaleLinear()
    .domain([0, Math.max(...bins.map(total))])
    .nice(3)
    .range([H - M.b, M.t]);
  const { ref, at } = usePointer(W);
  const any = bins.some(selected);
  return (
    <div ref={ref} className="relative" onPointerLeave={() => setTip(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="group" aria-label={label}>
        {y.ticks(3).map((t) => (
          <g key={t}>
            <line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} stroke="rgb(234 244 255 / 0.06)" />
            <text x={M.l - 5} y={y(t) + 3.5} textAnchor="end" fontSize="10" fill="#5E6B7E">
              {t >= 1000 ? `${t / 1000}k` : t}
            </text>
          </g>
        ))}
        {bins.map((b) => {
          let acc = 0;
          const on = selected(b);
          const n = total(b);
          return (
            <g
              key={b.lo}
              opacity={any && !on ? 0.35 : 1}
              className="cursor-pointer"
              tabIndex={0}
              role="button"
              aria-pressed={on}
              aria-label={`${b.lo}–${b.hi} ${unit}: ${fmtNum(n)} objects`}
              onClick={() => onPick(b)}
              onKeyDown={(e) => e.key === "Enter" && onPick(b)}
              onPointerMove={(e) => {
                const p = at(e);
                setTip({ x: p.px, y: y(n) * p.scale, title: `${b.lo}–${b.hi} ${unit}`, rows: [{ label: "objects", value: fmtNum(n) }, ...KEYS.filter((k) => b[k] > 0).map((k) => ({ color: COLOR[k], label: LABEL[k].toLowerCase(), value: fmtNum(b[k]) }))] });
              }}
            >
              <rect x={x(b.lo)! - 1} y={M.t} width={x.bandwidth() + 2} height={H - M.b - M.t} fill="transparent" />
              {KEYS.map((k) => {
                if (!b[k]) return null;
                const y0 = y(acc);
                acc += b[k];
                const y1 = y(acc);
                return <rect key={k} x={x(b.lo)} y={y1} width={x.bandwidth()} height={Math.max(0.5, y0 - y1 - 1)} fill={COLOR[k]} rx={1} />;
              })}
              {on && <rect x={x(b.lo)! - 1.5} y={y(n) - 1.5} width={x.bandwidth() + 3} height={y(0) - y(n) + 1.5} fill="none" stroke="#EAF4FF" strokeWidth={1.2} rx={2} />}
            </g>
          );
        })}
        {bins
          .filter((b) => b.lo % tickEvery === 0)
          .map((b) => (
            <text key={b.lo} x={x(b.lo)} y={H - 5} fontSize="10" fill="#5E6B7E">
              {fmtNum(b.lo)}
            </text>
          ))}
      </svg>
      <Tooltip tip={tip} />
    </div>
  );
}

/* ── Owners ───────────────────────────────────────────────── */

function Owners({ stats, onPick, active }: { stats: Stats; onPick: (owner: string) => void; active: string | null }) {
  const codes = useCodes();
  const rows = stats.owners.slice(0, 10);
  const max = Math.max(...rows.map((r) => r.total));
  return (
    <div className="flex flex-col gap-1">
      {rows.map((r) => {
        const name = codes?.owners[r.owner] ?? r.owner;
        const on = active === r.owner;
        return (
          <button key={r.owner} type="button" className={cn("row-hover grid grid-cols-[9rem_1fr_3.5rem] items-center gap-2 px-1.5 py-1 text-left", on && "bg-white/[0.06]")} aria-pressed={on} onClick={() => onPick(r.owner)} title={`${name}: ${fmtNum(r.PAY)} payloads (${fmtNum(r.active)} active), ${fmtNum(r["R/B"])} rocket bodies, ${fmtNum(r.DEB)} debris`}>
            <span className="truncate text-[12px] text-silver">{name}</span>
            <span className="flex h-2.5 gap-[2px]">
              {(["PAY", "R/B", "DEB"] as const).map((k) => (r[k] ? <span key={k} className="h-full rounded-[2px]" style={{ width: `${(r[k] / max) * 100}%`, background: COLOR[k] }} /> : null))}
            </span>
            <span className="num text-right text-[12px] text-white">{fmtNum(r.total)}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ── Page ─────────────────────────────────────────────────── */

export function AnalyticsPage() {
  const cat = useCatalog();
  const [stats, setStats] = useState<Stats | null>(null);
  const [year, setYear] = useState(0);
  const [incBin, setIncBin] = useState<[number, number] | null>(null);
  const [owner, setOwner] = useState<string | null>(null);
  const alt = useStore((s) => s.filters.alt);
  const h = useStore((s) => s.highlight);
  useRouteMode("explore");
  useEffect(() => {
    loadStats().then((s) => {
      setStats(s);
      setYear(s.population.at(-1)!.year);
    }, () => {});
    useStore.setState({ introDone: true });
    fly({ kind: "home", distance: 4.6 }, 1.2);
  }, []);

  const highlightWhere = (label: string, test: (i: number) => boolean) => {
    if (!cat) return;
    const ids: number[] = [];
    for (let i = 0; i < cat.n; i++) if (test(i)) ids.push(cat.cols.id[i]);
    useStore.setState({ highlight: { label, ids, dimOthers: true } });
    sound.tick();
  };
  const clearHighlight = () => useStore.setState({ highlight: null });

  const pickYear = (y: number) => {
    setYear(y);
    setOwner(null);
    setIncBin(null);
    highlightWhere(`Launched by ${y}`, (i) => cat!.launchYear[i] > 0 && cat!.launchYear[i] <= y);
  };

  if (!stats)
    return (
      <Dock title="Analytics" lead="Loading statistics…" wide>
        {null}
      </Dock>
    );
  const t = stats.totals;
  const lastYear = stats.population.at(-1)!.year;

  return (
    <Dock title="Analytics" lead="How the orbital population grew, where it sits and who owns it. Select any bar or year to show those objects on the globe." wide className="sm:!w-[36rem]">
      <Block>
        <div className="grid grid-cols-3 gap-4">
          <div>
            <p className="num text-[24px] font-[350] leading-none text-white">{fmtNum(t.onOrbit)}</p>
            <p className="mt-1 text-[11.5px] text-dim">cataloged objects in orbit</p>
          </div>
          <div>
            <p className="num text-[24px] font-[350] leading-none text-white">{fmtNum(t.everCataloged)}</p>
            <p className="mt-1 text-[11.5px] text-dim">ever cataloged since 1957</p>
          </div>
          <div>
            <p className="num text-[24px] font-[350] leading-none text-white">{fmtNum(t.decayed)}</p>
            <p className="mt-1 text-[11.5px] text-dim">have re-entered or left orbit</p>
          </div>
        </div>
        {h && (
          <div className="mt-3 flex items-center justify-between rounded-[10px] bg-white/[0.05] px-3 py-2">
            <span className="text-[12.5px] text-white">
              Showing: {h.label} <span className="num text-silver">({fmtNum(h.ids.length)})</span>
            </span>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => (clearHighlight(), setOwner(null), setIncBin(null))}>
              Clear
            </button>
          </div>
        )}
      </Block>

      <Block title="Objects in orbit, year by year" aside={<span className="num text-[12px] text-silver">{year === lastYear ? "today" : year}</span>}>
        <PopulationChart stats={stats} year={year} onYear={pickYear} />
        <Note className="mt-2">Each year shows what was in orbit at the end of it, rebuilt from launch and re-entry dates in the SATCAT. Debris dips where clouds re-entered; it jumps where satellites broke up. Select a year to show today&apos;s objects launched by then.</Note>
      </Block>

      <Block title="By altitude" aside={alt[0] !== DEFAULT_ALT[0] || alt[1] !== DEFAULT_ALT[1] ? <button type="button" className="text-[12px] text-blue hover:text-white" onClick={() => setFilters({ alt: DEFAULT_ALT })}>All altitudes</button> : undefined}>
        <StackedBars
          bins={stats.altitude.filter((b) => b.lo < 2000)}
          label="Objects by mean altitude, 50 km bands below 2,000 km. Select a band to filter the globe."
          unit="km"
          tickEvery={300}
          selected={(b) => alt[0] === b.lo && alt[1] === b.hi}
          onPick={(b) => {
            const on = alt[0] === b.lo && alt[1] === b.hi;
            setFilters({ ...DEFAULT_FILTERS, alt: on ? DEFAULT_ALT : [b.lo, b.hi] });
            sound.tick();
          }}
        />
        <Note className="mt-1.5">Low orbit only (below 2,000 km), where almost everything is. The tall peak between 450 and 500 km is mostly Starlink.</Note>
      </Block>

      <Block title="By inclination">
        <StackedBars
          bins={stats.inclination.filter((b) => b.lo < 120)}
          label="Objects by orbital inclination, 2° bands. Select a band to highlight it on the globe."
          unit="°"
          tickEvery={20}
          selected={(b) => incBin?.[0] === b.lo}
          onPick={(b) => {
            if (incBin?.[0] === b.lo) {
              setIncBin(null);
              return clearHighlight();
            }
            setIncBin([b.lo, b.hi]);
            setOwner(null);
            highlightWhere(`Inclination ${b.lo}–${b.hi}°`, (i) => cat!.cols.inc[i] >= b.lo && cat!.cols.inc[i] < b.hi);
          }}
        />
        <Note className="mt-1.5">Peaks mark where missions cluster: Starlink&apos;s shells near 53° and 43°, sun-synchronous orbits near 97–99°, geostationary satellites near 0°.</Note>
      </Block>

      <Block title="Who owns it">
        <Owners
          stats={stats}
          active={owner}
          onPick={(o) => {
            if (owner === o) {
              setOwner(null);
              return clearHighlight();
            }
            setOwner(o);
            setIncBin(null);
            highlightWhere(`Owner ${o}`, (i) => cat!.cols.owner[i] === o);
          }}
        />
        <div className="mt-2">
          <Legend keys={["PAY", "R/B", "DEB"]} />
        </div>
        <Note className="mt-1.5">Ownership as recorded in the SATCAT. &quot;CIS&quot; is the Soviet Union and Russia. Debris counts against whoever owned the object it came from.</Note>
      </Block>

      <Block title="Re-entries per year">
        <ReentryChart stats={stats} />
      </Block>
    </Dock>
  );
}

function ReentryChart({ stats }: { stats: Stats }) {
  const [tip, setTip] = useState<Tip>(null);
  const data = stats.decaysByYear.filter((d) => d.year >= 1958);
  const W = 560;
  const H = 110;
  const M = { l: 36, r: 4, t: 6, b: 18 };
  const x = scaleBand<number>()
    .domain(data.map((d) => d.year))
    .range([M.l, W - M.r])
    .paddingInner(0.15);
  const y = scaleLinear()
    .domain([0, Math.max(...data.map((d) => d.n))])
    .nice(3)
    .range([H - M.b, M.t]);
  const { ref, at } = usePointer(W);
  return (
    <div ref={ref} className="relative" onPointerLeave={() => setTip(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Cataloged objects that re-entered each year">
        {y.ticks(3).map((t) => (
          <g key={t}>
            <line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} stroke="rgb(234 244 255 / 0.06)" />
            <text x={M.l - 5} y={y(t) + 3.5} textAnchor="end" fontSize="10" fill="#5E6B7E">
              {t >= 1000 ? `${t / 1000}k` : t}
            </text>
          </g>
        ))}
        {data.map((d) => (
          <g key={d.year} onPointerMove={(e) => { const p = at(e); setTip({ x: p.px, y: y(d.n) * p.scale, title: String(d.year), rows: [{ label: "re-entered", value: fmtNum(d.n) }] }); }}>
            <rect x={x(d.year)! - 1} y={M.t} width={x.bandwidth() + 2} height={H - M.b - M.t} fill="transparent" />
            <rect x={x(d.year)} y={y(d.n)} width={x.bandwidth()} height={Math.max(0.5, y(0) - y(d.n))} fill="#2196D3" rx={1} />
          </g>
        ))}
        {data
          .filter((d) => d.year % 10 === 0)
          .map((d) => (
            <text key={d.year} x={x(d.year)} y={H - 5} fontSize="10" fill="#5E6B7E">
              {d.year}
            </text>
          ))}
      </svg>
      <Tooltip tip={tip} />
      <Note className="mt-1.5">Cataloged objects whose orbits decayed each year, from the SATCAT. Peaks follow high solar activity, which heats and expands the upper atmosphere, and the deliberate de-orbiting of large constellations.</Note>
    </div>
  );
}
