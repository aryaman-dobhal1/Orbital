"use client";

import { useMemo, useState } from "react";
import { useCatalog } from "@/lib/hooks/use-orbital";
import { DEFAULT_FILTERS, fly, select, setFilters, useStore } from "@/state/store";
import { REGIMES } from "@/lib/catalog/catalog";
import { fmtNum } from "@/lib/format";
import { cn } from "@/lib/cn";
import { sound } from "@/lib/sound";
import type { Regime } from "@/lib/orbit/elements";
import { useRouteMode } from "@/components/shell/use-route-mode";
import { Block, Dock, Note } from "./dock";

type Key = Regime | "SSO" | "POLAR";

const INFO: { k: Key; name: string; where: string; period: string; text: string; example: string[]; distance: number }[] = [
  {
    k: "LEO",
    name: "Low Earth orbit",
    where: "Up to 2,000 km",
    period: "about 88–127 min",
    text: "Close enough for sharp pictures and fast internet, cheap enough to reach, and where crewed stations fly. The thin air that remains slowly drags objects down, so anything low eventually re-enters.",
    example: ["ISS (ZARYA)"],
    distance: 3.1,
  },
  {
    k: "MEO",
    name: "Medium Earth orbit",
    where: "2,000–35,000 km, mostly near 20,000 km",
    period: "about 2–24 h",
    text: "Home of the navigation systems: GPS, GLONASS, Galileo and BeiDou. High enough that each satellite sees a large part of the Earth, so a few dozen cover the whole planet.",
    example: ["NAVSTAR"],
    distance: 14,
  },
  {
    k: "GEO",
    name: "Geosynchronous orbit",
    where: "35,786 km",
    period: "one sidereal day, 23 h 56 min",
    text: "A satellite here goes round exactly as fast as the Earth turns. Over the equator it appears to hang still in the sky, which is why satellite dishes can point at one spot. Weather and broadcast satellites line up along this ring.",
    example: ["GOES 18"],
    distance: 26,
  },
  {
    k: "HEO",
    name: "Highly elliptical orbit",
    where: "Low perigee, very high apogee",
    period: "often 12 h",
    text: "Long, stretched orbits that dawdle near their highest point. Molniya orbits, invented for Soviet communications, spend hours over high northern latitudes that geostationary satellites can't see well.",
    example: ["MOLNIYA"],
    distance: 26,
  },
  {
    k: "SSO",
    name: "Sun-synchronous orbit",
    where: "Usually 500–1,000 km, inclination about 97–99°",
    period: "about 95–105 min",
    text: "Tilted just past the poles so that the Earth's bulge swings the orbit round once a year, keeping pace with the Sun. The satellite crosses each latitude at the same local time every day, so images are lit the same way. Most Earth-imaging satellites use it.",
    example: ["LANDSAT 9", "SENTINEL-2A"],
    distance: 3.1,
  },
  {
    k: "POLAR",
    name: "Polar orbit",
    where: "Inclination 80–100°",
    period: "varies",
    text: "An orbit over or near both poles. As the Earth turns underneath, the satellite passes over every part of it, which is what weather and mapping missions need.",
    example: ["NOAA 20"],
    distance: 3.1,
  },
];

export function RegimesPage() {
  const cat = useCatalog();
  const filters = useStore((s) => s.filters);
  const [open, setOpen] = useState<Key | null>(null);
  useRouteMode("explore");

  const counts = useMemo(() => {
    const out: Record<string, number> = { SSO: 0, POLAR: 0 };
    REGIMES.forEach((r) => (out[r] = 0));
    if (!cat) return out;
    for (let i = 0; i < cat.n; i++) {
      out[REGIMES[cat.regime[i]]]++;
      if (cat.flags[i] & 1) out.SSO++;
      if (cat.flags[i] & 2) out.POLAR++;
    }
    return out;
  }, [cat]);

  const active: Key | null = filters.sso ? "SSO" : filters.polar ? "POLAR" : filters.regime;
  const choose = (r: (typeof INFO)[number]) => {
    sound.tick();
    if (active === r.k) {
      setFilters({ regime: null, sso: false, polar: false });
      setOpen(null);
      return;
    }
    setOpen(r.k);
    setFilters({ ...DEFAULT_FILTERS, regime: r.k === "SSO" || r.k === "POLAR" ? null : r.k, sso: r.k === "SSO", polar: r.k === "POLAR" });
    useStore.setState({ highlight: null });
    fly({ kind: "home", distance: r.distance }, 1.6);
  };
  const example = (names: string[]) => {
    if (!cat) return -1;
    for (const n of names) {
      const hit = cat.search(n, 1)[0];
      if (hit !== undefined) return hit;
    }
    return -1;
  };

  return (
    <Dock title="Orbital regimes" lead="Where satellites go, and why. Choose one to see only its objects on the globe." wide>
      <div className="px-2">
        {INFO.map((r) => {
          const on = active === r.k;
          const ex = open === r.k ? example(r.example) : -1;
          return (
            <div key={r.k} className={cn("rounded-[10px]", on && "bg-white/[0.04]")}>
              <button type="button" className="row-hover flex w-full items-baseline justify-between gap-3 px-2 py-2.5 text-left" aria-pressed={on} onClick={() => choose(r)}>
                <span>
                  <span className={cn("block text-[14px]", on ? "text-white" : "text-white/90")}>{r.name}</span>
                  <span className="block text-[12px] text-dim">{r.where}</span>
                </span>
                <span className="num text-[14px] text-silver">{fmtNum(counts[r.k] ?? 0)}</span>
              </button>
              {on && (
                <div className="px-2 pb-3">
                  <p className="text-[12.5px] leading-relaxed text-silver">{r.text}</p>
                  <p className="num mt-1.5 text-[12px] text-dim">One orbit: {r.period}</p>
                  {ex >= 0 && (
                    <button type="button" className="btn btn-sm mt-2" onClick={() => select(cat!.cols.id[ex], { fly: true })}>
                      Show an example: {cat!.cols.name[ex]}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <Block className="mt-2">
        <Note>
          Regimes come from each object&apos;s own mean elements: perigee, apogee, period and inclination. Sun-synchronous and polar orbits are mostly low orbits too, so they overlap with LEO. Above GEO, a few objects sit in even higher orbits ({fmtNum(counts.BEYOND ?? 0)}).
        </Note>
      </Block>
    </Dock>
  );
}
