"use client";

import { useEffect, useMemo, useState } from "react";
import { useCatalog } from "@/lib/hooks/use-orbital";
import { onlyCategories, setFilters, setLayers, useStore, DEFAULT_ALT, fly } from "@/state/store";
import { CAT, CATEGORIES, GROUPS } from "@/lib/catalog/schema";
import { loadStats, type Stats } from "@/lib/catalog/stats";
import { fmtNum } from "@/lib/format";
import { cn } from "@/lib/cn";
import { sound } from "@/lib/sound";
import { useRouteMode } from "@/components/shell/use-route-mode";
import { Block, Dock, Figure, Note, Segmented, Source } from "./dock";

type View = "debris" | "derelict" | "all";

const EVENTS = [
  {
    group: "fengyun-1c-debris",
    title: "Fengyun-1C anti-satellite test",
    date: "11 January 2007",
    text: "China destroyed its own retired weather satellite with a missile at about 865 km. Within three months more than 1,600 fragments were being tracked, and the count kept growing for years. At that height many will stay up for decades.",
    source: { label: "NASA Orbital Debris Quarterly News, April 2007", url: "https://orbitaldebris.jsc.nasa.gov/quarterly-news/pdfs/odqnv11i2.pdf" },
  },
  {
    group: "cosmos-2251-debris",
    group2: "iridium-33-debris",
    title: "Iridium 33 and Cosmos 2251 collide",
    date: "10 February 2009",
    text: "A working Iridium communications satellite and a dead Russian Cosmos satellite hit each other at about 790 km over Siberia. It was the first accidental collision between two intact satellites, and it left two debris clouds that spread around the planet.",
    source: { label: "NASA Orbital Debris Quarterly News, April 2009", url: "https://orbitaldebris.jsc.nasa.gov/quarterly-news/pdfs/odqnv13i2.pdf" },
  },
  {
    group: "cosmos-1408-debris",
    title: "Cosmos 1408 anti-satellite test",
    date: "15 November 2021",
    text: "Russia destroyed a defunct satellite at about 480 km, just above the space station's orbit. About 1,600 fragments were cataloged and the station's crew sheltered in their return vehicles. At that low height drag pulled most of the cloud down within a few years.",
    source: { label: "NASA Orbital Debris Quarterly News, February 2022", url: "https://orbitaldebris.jsc.nasa.gov/quarterly-news/pdfs/odqnv26i1.pdf" },
  },
] as const;

function AltitudeBars({ stats, view }: { stats: Stats; view: View }) {
  const alt = useStore((s) => s.filters.alt);
  const bins = stats.altitude.filter((b) => b.lo < 2000);
  const val = (b: Stats["altitude"][number]) => (view === "debris" ? b.DEB : view === "derelict" ? b.DEB + b["R/B"] : b.DEB + b["R/B"] + b.PAY + b.UNK);
  const max = Math.max(...bins.map(val));
  const W = 360;
  const H = 120;
  const bw = W / bins.length;
  const selected = (b: { lo: number; hi: number }) => alt[0] === b.lo && alt[1] === b.hi;
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H + 16}`} className="w-full" role="group" aria-label="Cataloged objects by altitude, 50 km bands. Select a band to show only that band on the globe.">
        {bins.map((b, k) => {
          const h = (val(b) / max) * H;
          const on = selected(b);
          return (
            <g key={b.lo}>
              <rect
                x={k * bw + 0.5}
                y={H - h}
                width={bw - 1}
                height={Math.max(h, 0.5)}
                rx={1}
                fill={on ? "#EAF4FF" : "#FF4057"}
                fillOpacity={on ? 1 : alt[0] !== DEFAULT_ALT[0] || alt[1] !== DEFAULT_ALT[1] ? 0.35 : 0.8}
                className="cursor-pointer"
                tabIndex={0}
                role="button"
                aria-label={`${b.lo}–${b.hi} km: ${fmtNum(val(b))} objects`}
                onClick={() => (setFilters({ alt: on ? DEFAULT_ALT : [b.lo, b.hi] }), sound.tick())}
                onKeyDown={(e) => e.key === "Enter" && setFilters({ alt: on ? DEFAULT_ALT : [b.lo, b.hi] })}
              >
                <title>{`${b.lo}–${b.hi} km: ${fmtNum(val(b))}`}</title>
              </rect>
            </g>
          );
        })}
        {[200, 500, 800, 1200, 1600].map((km) => {
          const k = bins.findIndex((b) => b.lo === km);
          return k < 0 ? null : (
            <text key={km} x={k * bw} y={H + 12} fontSize="9" fill="#5E6B7E">
              {km}
            </text>
          );
        })}
      </svg>
      <div className="mt-0.5 flex justify-between text-[11px] text-dim">
        <span>altitude, km</span>
        {(alt[0] !== DEFAULT_ALT[0] || alt[1] !== DEFAULT_ALT[1]) && (
          <button type="button" className="text-blue hover:text-white" onClick={() => setFilters({ alt: DEFAULT_ALT })}>
            Show all altitudes
          </button>
        )}
      </div>
    </div>
  );
}

export function DebrisPage() {
  const cat = useCatalog();
  const [stats, setStats] = useState<Stats | null>(null);
  const [view, setView] = useState<View>("debris");
  const h = useStore((s) => s.highlight);
  const shells = useStore((s) => s.layers.shells);
  useRouteMode("debris", () => {
    onlyCategories(["debris"]);
    setLayers({ shells: true, labels: false });
    fly({ kind: "home", distance: 4.2 }, 1.6);
  });
  useEffect(() => {
    loadStats().then(setStats, () => {});
    return () => setLayers({ labels: true });
  }, []);
  useEffect(() => {
    onlyCategories(view === "debris" ? ["debris"] : view === "derelict" ? ["debris", "rocket", "inactive"] : CATEGORIES.map((c) => c.id));
  }, [view]);

  // How many of each event's fragments are still in the catalogue today.
  const eventCounts = useMemo(() => {
    const out = new Map<string, number>();
    if (!cat) return out;
    const keys = new Map(GROUPS.map((g, k) => [k, g.key as string]));
    for (let i = 0; i < cat.n; i++) for (const g of cat.cols.groups[i]) {
      const k = keys.get(g);
      if (k && k.endsWith("-debris")) out.set(k, (out.get(k) ?? 0) + 1);
    }
    return out;
  }, [cat]);

  const deb = cat ? cat.cols.cat.reduce((n, c) => n + (c === CAT.debris ? 1 : 0), 0) : 0;
  const rb = cat ? cat.cols.cat.reduce((n, c) => n + (c === CAT.rocket ? 1 : 0), 0) : 0;
  const t = stats?.totals;

  return (
    <Dock title="Debris" lead="Fragments, spent rocket stages and dead satellites: what is tracked, where it sits and where it came from." wide>
      <Block>
        <Segmented
          label="What to show"
          value={view}
          onChange={setView}
          options={[
            { k: "debris", label: "Fragments" },
            { k: "derelict", label: "Fragments and derelicts" },
            { k: "all", label: "Everything" },
          ]}
        />
        <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
          <Figure value={fmtNum(t?.onOrbitByType.DEB ?? deb)} label="cataloged fragments in orbit" tone="text-red" />
          <Figure value={fmtNum(t?.onOrbitByType["R/B"] ?? rb)} label="spent rocket bodies" tone="text-amber" />
        </div>
        <label className="mt-3 flex items-center gap-2 text-[12.5px] text-silver">
          <input type="checkbox" className="accent-[#38BDF8]" checked={shells} onChange={(e) => setLayers({ shells: e.target.checked })} /> Show density shells
        </label>
        <Note className="mt-1">Shells are shaded by how many cataloged objects sit at each height. They are drawn to scale.</Note>
      </Block>

      <Block title="Where it is">
        {stats ? <AltitudeBars stats={stats} view={view} /> : <p className="text-[12px] text-dim">Loading…</p>}
        <Note className="mt-2">Most debris sits between 700 and 1,000 km. There the air is too thin to drag fragments down for decades, and it is also where Earth-watching satellites fly. Select a band to show only it on the globe.</Note>
      </Block>

      <Block title="Three events that shaped it">
        <div className="flex flex-col gap-3">
          {EVENTS.map((e) => {
            const n = (eventCounts.get(e.group) ?? 0) + ("group2" in e ? (eventCounts.get(e.group2) ?? 0) : 0);
            const label = e.title;
            const on = h?.label === label;
            return (
              <article key={e.group}>
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-[13px] text-white">{e.title}</h3>
                  <span className="num shrink-0 text-[11.5px] text-dim">{e.date}</span>
                </div>
                <p className="mt-1 text-[12.5px] leading-relaxed text-silver">{e.text}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-pressed={on}
                    disabled={!cat || n === 0}
                    onClick={() => {
                      if (!cat) return;
                      if (on) return useStore.setState({ highlight: null });
                      setView("all");
                      const ids: number[] = [];
                      for (let i = 0; i < cat.n; i++) if (cat.inGroup(i, e.group) || ("group2" in e && cat.inGroup(i, e.group2))) ids.push(cat.cols.id[i]);
                      useStore.setState({ highlight: { label, ids, dimOthers: true } });
                      sound.pulse(3);
                    }}
                  >
                    {on ? "Showing" : "Show"} {fmtNum(n)} still in orbit
                  </button>
                  <Source href={e.source.url}>{e.source.label}</Source>
                </div>
              </article>
            );
          })}
        </div>
      </Block>

      <Block title="What isn't on this map">
        <p className="text-[12.5px] leading-relaxed text-silver">
          Only objects big enough to track, roughly 10 cm and up in low orbit, are cataloged. ESA&apos;s statistical models estimate about a million fragments between 1 and 10 cm, and well over 100 million smaller than 1 cm. Each can still damage a spacecraft at 7–10 km/s.
        </p>
        <p className="mt-2 text-[12.5px] leading-relaxed text-silver">
          Every dot here is drawn far larger than the object it stands for, often thousands of times. The real debris field is mostly empty space; the danger comes from the speeds, not crowding.
        </p>
        <div className="mt-2 flex flex-col gap-1">
          <Source href="https://www.esa.int/Space_Safety/Space_Debris/Space_debris_by_the_numbers">ESA: Space debris by the numbers</Source>
          <Source href="https://www.esa.int/Space_Safety/Space_Debris/ESA_Space_Environment_Report_2025">ESA Space Environment Report</Source>
          <Source href="https://orbitaldebris.jsc.nasa.gov/faq/">NASA Orbital Debris Program Office FAQ</Source>
        </div>
      </Block>

      <Block title="Cascades">
        <Note>
          In 1978 NASA scientists Donald Kessler and Burton Cour-Palais showed that if enough objects share an orbit, collisions make fragments faster than drag removes them, and each collision raises the odds of the next. Whether parts of low orbit have already passed that point is still debated. That is why new satellites are expected to leave their orbits within years of their missions ending.
        </Note>
      </Block>
      <p className={cn("px-4 pb-2 text-[11px] text-dim", !cat && "hidden")}>Counts from the CelesTrak SATCAT, refreshed when Orbital&apos;s data was built.</p>
    </Dock>
  );
}
