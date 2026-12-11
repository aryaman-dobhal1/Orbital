"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/state/store";
import { useRouteMode } from "@/components/shell/use-route-mode";
import { Intro, useIntro } from "@/components/shell/intro";
import { LeftPanel } from "@/components/panels/left-panel";
import { loadStats, type Stats } from "@/lib/catalog/stats";
import { useCatalog } from "@/lib/hooks/use-orbital";
import { fmtNum } from "@/lib/format";

/** "Humanity above Earth": the orbital footprint in a few numbers, and its growth since 1957. */
export function HumanityCounter({ className = "" }: { className?: string }) {
  const [stats, setStats] = useState<Stats | null>(null);
  const cat = useCatalog();
  useEffect(() => {
    loadStats().then(setStats, () => {});
  }, []);
  const regimes = useMemo(() => {
    const r = [0, 0, 0, 0, 0];
    if (cat) for (let i = 0; i < cat.n; i++) r[cat.regime[i]]++;
    return r;
  }, [cat]);
  if (!stats) return null;
  const pop = stats.population;
  const max = Math.max(...pop.map((p) => p.PAY + p["R/B"] + p.DEB + p.UNK));
  const pts = pop.map((p, k) => `${(k / (pop.length - 1)) * 100},${30 - ((p.PAY + p["R/B"] + p.DEB + p.UNK) / max) * 28}`).join(" ");
  const debPts = pop.map((p, k) => `${(k / (pop.length - 1)) * 100},${30 - (p.DEB / max) * 28}`).join(" ");
  const t = stats.totals;
  const first = pop[0]?.year ?? 1957;
  const last = pop.at(-1)?.year ?? new Date().getFullYear();
  return (
    <section className={`panel pointer-events-auto w-[19.5rem] p-4 ${className}`} aria-label="Humanity above Earth">
      <p className="text-[12.5px] text-silver">Humanity above Earth</p>
      <p className="display num mt-1 text-[34px] font-[250] leading-none text-white">{fmtNum(t.onOrbit)}</p>
      <p className="mt-2 text-[12.5px] leading-relaxed text-silver">
        cataloged objects in orbit. <span className="text-white">{fmtNum(t.activeCelestrak)}</span> are working satellites;{" "}
        <span className="text-white">{fmtNum(t.onOrbitByType.DEB ?? 0)}</span> are debris and <span className="text-white">{fmtNum(t.onOrbitByType["R/B"] ?? 0)}</span> are spent rocket stages. Most sit in low orbit ({fmtNum(regimes[0])}).
      </p>
      <Link href="/analytics#population" className="mt-3 block rounded-lg transition-colors hover:bg-white/[0.03]" title="Open the population history">
        <svg viewBox="0 0 100 32" className="h-12 w-full overflow-visible" preserveAspectRatio="none" aria-label={`Cataloged objects in orbit, ${first} to ${last}`}>
          <polyline points={`0,30 ${pts} 100,30`} fill="rgb(56 189 248 / 0.10)" stroke="none" />
          <polyline points={pts} fill="none" stroke="#38BDF8" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
          <polyline points={debPts} fill="none" stroke="#FF4057" strokeOpacity="0.85" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="relative mt-1 flex justify-between text-[11px] text-dim">
          <span className="num">{first}</span>
          <span>
            <span className="text-blue">all objects</span>, <span className="text-red">debris</span>
          </span>
          <span className="num">{last}</span>
        </div>
      </Link>
      <p className="mt-2.5 text-[11.5px] leading-snug text-dim">Counts cover tracked objects, roughly 10 cm and larger in low orbit. Smaller fragments go uncounted.</p>
    </section>
  );
}

export function Explore() {
  useRouteMode("explore");
  const { show, done } = useIntro();
  const selected = useStore((s) => s.selected);
  useEffect(() => {
    useStore.setState({ introActive: show !== false });
    return () => useStore.setState({ introActive: false });
  }, [show]);
  return (
    <>
      {show && <Intro onDone={done} />}
      {show === false && (
        <>
          <LeftPanel />
          {/* Bottom right, beside the time bar; the object panel takes this corner when open. */}
          {selected === null && (
            <div className="pointer-events-none fixed bottom-3 right-3 z-10 hidden min-[1680px]:block">
              <HumanityCounter />
            </div>
          )}
        </>
      )}
    </>
  );
}
