"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Menu, Settings2, Volume2, VolumeX, X } from "lucide-react";
import type { Catalog } from "@/lib/catalog/catalog";
import { useCatalog, useNow } from "@/lib/hooks/use-orbital";
import { fmtAge, fmtNum, fmtTime } from "@/lib/format";
import { sound, type SoundSettings } from "@/lib/sound";
import { cn } from "@/lib/cn";
import { Logo } from "./logo";
import { SettingsPanel } from "./settings";

export const NAV = [
  { href: "/", label: "Explore" },
  { href: "/iss", label: "ISS" },
  { href: "/passes", label: "Passes" },
  { href: "/debris", label: "Debris" },
  { href: "/database", label: "Database" },
  { href: "/analytics", label: "Analytics" },
  { href: "/stories", label: "Stories" },
];
export const MORE = [
  { href: "/regimes", label: "Orbital regimes", note: "LEO, MEO, GEO, HEO, SSO, polar" },
  { href: "/conjunctions", label: "Close approaches", note: "SOCRATES + proximity explorer" },
  { href: "/launches", label: "Launch archive", note: "Every launch since 1957" },
  { href: "/constellations", label: "Constellations", note: "Starlink, GPS, Galileo…" },
  { href: "/lab", label: "Simulation lab", note: "Hypothetical orbits" },
  { href: "/challenge", label: "Orbit challenge", note: "A quiz answered from live data" },
  { href: "/about", label: "Data & methods", note: "Sources, accuracy, limits" },
];

export function useSound() {
  const [s, setS] = useState<SoundSettings>(sound.settings);
  useEffect(() => sound.subscribe(setS), []);
  return s;
}

function UtcClock() {
  const now = useNow(1);
  return (
    <span className="num hidden text-[13px] text-silver xl:inline" title="Coordinated Universal Time (wall clock)">
      <span className="text-white">{now ? fmtTime(now) : "--:--:--"}</span> UTC
    </span>
  );
}

function DataStatus({ catalog }: { catalog: Catalog | null }) {
  const cat = useCatalog() ?? catalog;
  const now = useNow(0.2);
  if (!cat) return <span className="blink hidden text-[12.5px] text-silver lg:inline">Loading catalogue…</span>;
  const live = cat.live.state === "live";
  const fetched = live && cat.live.fetchedAt ? Date.parse(cat.live.fetchedAt) : Date.parse(cat.generatedAt);
  return (
    <Link href="/about#freshness" className="pointer-events-auto hidden items-center gap-2 rounded-full px-2.5 py-1 text-[12.5px] text-silver transition-colors hover:bg-white/5 hover:text-white lg:flex" title={live ? "Orbital elements refreshed from CelesTrak through ORBITAL's 2-hour cache" : cat.live.state === "loading" ? "Checking CelesTrak for fresher elements" : `Using the build-time snapshot (${cat.live.message ?? "live refresh unavailable"})`}>
      <span className={cn("h-1.5 w-1.5 rounded-full", live ? "bg-blue" : cat.live.state === "loading" ? "blink bg-silver" : "bg-amber")} />
      <span className="num">
        <span className="text-white">{fmtNum(cat.n)}</span> objects, {live ? "updated" : cat.live.state === "loading" ? "checking for updates," : "snapshot from"} {fmtAge(now - fetched)}
      </span>
    </Link>
  );
}

export function SoundButton({ className }: { className?: string }) {
  const s = useSound();
  return (
    <button type="button" className={cn("btn btn-ghost btn-sm pointer-events-auto", className)} aria-pressed={s.enabled} aria-label={s.enabled ? "Turn sound off" : "Turn sound on (synthesised, artistic)"} title="Synthesised soundscape (artistic: space itself is silent)" onClick={() => void sound.setEnabled(!s.enabled)}>
      {s.enabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
    </button>
  );
}

export function TopBar({ catalog }: { catalog: Catalog | null }) {
  const path = usePathname();
  const [more, setMore] = useState(false);
  const [settings, setSettings] = useState(false);
  const [mobile, setMobile] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setMore(false);
    setMobile(false);
  }, [path]);
  useEffect(() => {
    if (!more) return;
    const close = (e: MouseEvent) => {
      if (!moreRef.current?.contains(e.target as Node)) setMore(false);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [more]);
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-40 flex h-14 items-center gap-3 bg-gradient-to-b from-space/85 via-space/50 to-transparent px-3 sm:px-6">
      <Link href="/" className="pointer-events-auto flex items-center gap-2.5" aria-label="Orbital home">
        <Logo />
        <span className="display text-[17px] font-[350] leading-none text-white" style={{ fontStretch: "125%" }}>
          Orbital
        </span>
      </Link>
      <nav className="pointer-events-auto ml-6 hidden items-center gap-0.5 lg:flex" aria-label="Main">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} aria-current={active(n.href) ? "page" : undefined} className={cn("relative rounded-full px-3 py-1.5 text-[13px] transition-colors", active(n.href) ? "bg-white/[0.07] text-white" : "text-silver hover:text-white")} onClick={() => sound.tick()}>
            {n.label}
          </Link>
        ))}
        <div ref={moreRef} className="relative">
          <button type="button" className={cn("flex items-center gap-1 rounded-full px-3 py-1.5 text-[13px] transition-colors", MORE.some((m) => active(m.href)) ? "bg-white/[0.07] text-white" : "text-silver hover:text-white")} aria-expanded={more} onClick={() => setMore((v) => !v)}>
            More <ChevronDown size={12} />
          </button>
          {more && (
            <div className="panel popover rise absolute left-0 top-10 w-72 p-1.5">
              {MORE.map((m) => (
                <Link key={m.href} href={m.href} className="row-hover block px-3 py-2" aria-current={active(m.href)}>
                  <span className="block text-[13px] text-white">{m.label}</span>
                  <span className="block text-[12px] text-dim">{m.note}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </nav>
      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        <DataStatus catalog={catalog} />
        <UtcClock />
        <Link href="/control" className="btn btn-sm pointer-events-auto hidden md:inline-flex" onClick={() => sound.whoosh(1)}>
          Control room
        </Link>
        <SoundButton />
        <button type="button" className="btn btn-ghost btn-sm pointer-events-auto" aria-label="Display settings" aria-expanded={settings} onClick={() => setSettings((v) => !v)}>
          <Settings2 size={15} />
        </button>
        <button type="button" className="btn btn-ghost btn-sm pointer-events-auto lg:hidden" aria-label="Menu" aria-expanded={mobile} onClick={() => setMobile((v) => !v)}>
          {mobile ? <X size={16} /> : <Menu size={16} />}
        </button>
      </div>
      {settings && <SettingsPanel onClose={() => setSettings(false)} />}
      {mobile && (
        <div className="panel popover rise pointer-events-auto fixed inset-x-2 top-16 z-50 max-h-[75vh] overflow-y-auto p-2 lg:hidden">
          {[...NAV, ...MORE, { href: "/control", label: "Control room" }].map((n) => (
            <Link key={n.href} href={n.href} className={cn("row-hover block px-3 py-2.5 text-[14px]", active(n.href) ? "text-white" : "text-silver")}>
              {n.label}
            </Link>
          ))}
        </div>
      )}
    </header>
  );
}
