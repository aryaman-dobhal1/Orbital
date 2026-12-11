"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, Volume2, VolumeX, X } from "lucide-react";
import { useCatalog } from "@/lib/hooks/use-orbital";
import { clock, DEFAULT_FILTERS, fly, select, setFilters, useStore, type FollowMode } from "@/state/store";
import { CAT, GROUPS, ISS_ID } from "@/lib/catalog/schema";
import type { Catalog } from "@/lib/catalog/catalog";
import { REGIMES } from "@/lib/catalog/catalog";
import { fmtNum } from "@/lib/format";
import { cn } from "@/lib/cn";
import { sound } from "@/lib/sound";
import { useRouteMode } from "@/components/shell/use-route-mode";
import { Dock, Note } from "./dock";

/* Each chapter sets the scene from a clean slate: filters, highlight, selection, camera and clock.
   Captions only state what the data on screen shows or what the cited pages elsewhere in Orbital say. */

type Scene = {
  highlight?: (cat: Catalog) => { label: string; ids: number[] };
  filters?: Partial<typeof DEFAULT_FILTERS>;
  select?: number | ((cat: Catalog) => number | null);
  follow?: FollowMode;
  distance?: number;
  latlon?: [number, number, number];
  rate?: number;
  earthLock?: boolean;
  shells?: boolean;
  orbits?: boolean;
};
type Chapter = { title: string; text: (cat: Catalog) => string; scene: Scene };
type Story = { id: string; title: string; summary: string; chapters: Chapter[] };

const byYear = (y: number) => (cat: Catalog) => {
  const ids: number[] = [];
  for (let i = 0; i < cat.n; i++) if (cat.launchYear[i] > 0 && cat.launchYear[i] <= y) ids.push(cat.cols.id[i]);
  return { label: `Launched by ${y}`, ids };
};
const group = (keys: string[], label: string) => (cat: Catalog) => {
  const gi = keys.map((k) => GROUPS.findIndex((g) => g.key === k));
  const ids: number[] = [];
  for (let i = 0; i < cat.n; i++) if (gi.some((g) => cat.cols.groups[i].includes(g))) ids.push(cat.cols.id[i]);
  return { label, ids };
};
const named = (prefix: string) => (cat: Catalog) => {
  const i = cat.search(prefix, 1)[0];
  return i === undefined ? null : cat.cols.id[i];
};
const count = (cat: Catalog, f: (i: number) => boolean) => {
  let n = 0;
  for (let i = 0; i < cat.n; i++) if (f(i)) n++;
  return n;
};
const groupCount = (cat: Catalog, key: string) => {
  const g = GROUPS.findIndex((x) => x.key === key);
  return count(cat, (i) => cat.cols.groups[i].includes(g));
};

const STORIES: Story[] = [
  {
    id: "growth",
    title: "From one satellite to thirty thousand",
    summary: "How the sky filled up, shown with objects that are still in orbit today.",
    chapters: [
      { title: "1960", text: (c) => `Only ${fmtNum(byYear(1960)(c).ids.length)} objects launched by the end of 1960 are still up there. Vanguard 1, from 1958, is the oldest.`, scene: { highlight: byYear(1960), distance: 4.6 } },
      { title: "1970", text: (c) => `By 1970 the space race had left ${fmtNum(byYear(1970)(c).ids.length)} objects that are still in orbit, many of them spent rocket stages and fragments.`, scene: { highlight: byYear(1970), distance: 4.6 } },
      { title: "2000", text: (c) => `By 2000: ${fmtNum(byYear(2000)(c).ids.length)}. Navigation satellites fill medium orbit and a ring of communications satellites circles the equator far out.`, scene: { highlight: byYear(2000), distance: 12 } },
      { title: "2018", text: (c) => `By 2018: ${fmtNum(byYear(2018)(c).ids.length)}. The growth so far came over sixty years.`, scene: { highlight: byYear(2018), distance: 4.6 } },
      { title: "Today", text: (c) => `Today: ${fmtNum(c.n)} objects with public orbits. Most of the jump since 2019 is broadband constellations in low orbit.`, scene: { distance: 4.6 } },
    ],
  },
  {
    id: "iss",
    title: "Ninety minutes with the ISS",
    summary: "Ride along with the space station for one orbit.",
    chapters: [
      { title: "The station", text: () => "The International Space Station, drawn enlarged so it can be seen. It is about 420 km up and moving at roughly 28,000 km/h.", scene: { select: ISS_ID, follow: "chase", rate: 1 } },
      { title: "Speeding up", text: () => "At 60× speed, one orbit takes a minute and a half. Watch the ground slide past below.", scene: { select: ISS_ID, follow: "chase", rate: 60 } },
      { title: "The horizon", text: () => "From the side you can see how thin the layer of air is, and how close the station is to it.", scene: { select: ISS_ID, follow: "horizon", rate: 60 } },
      { title: "Looking down", text: () => "Directly above the station, looking down along its path. It crosses a continent in about ten minutes.", scene: { select: ISS_ID, follow: "nadir", rate: 60 } },
      { title: "Sunrise and sunset", text: () => "Every orbit takes the crew through one day and one night: about sixteen sunrises every 24 hours.", scene: { select: ISS_ID, follow: "free", rate: 120 } },
    ],
  },
  {
    id: "gps",
    title: "The navigation shell",
    summary: "Four global navigation systems, 20,000 km up.",
    chapters: [
      { title: "Medium Earth orbit", text: (c) => `${fmtNum(count(c, (i) => c.regime[i] === REGIMES.indexOf("MEO")))} cataloged objects sit in medium orbit, between low orbit and the geostationary ring.`, scene: { filters: { regime: "MEO" }, distance: 14 } },
      { title: "GPS", text: (c) => `The ${fmtNum(groupCount(c, "gps-ops"))} operational GPS satellites, in six orbital planes. A receiver needs four in view to work out where it is.`, scene: { highlight: group(["gps-ops"], "GPS"), distance: 14 } },
      { title: "Four systems", text: () => "GPS, Russia's GLONASS, Europe's Galileo and China's BeiDou. Your phone likely listens to all of them.", scene: { highlight: group(["gps-ops", "glo-ops", "galileo", "beidou"], "Navigation satellites"), distance: 15 } },
      { title: "Twice a day", text: () => "Speeded up, each GPS satellite goes round twice a day, so the same pattern repeats over the ground every sidereal day.", scene: { highlight: group(["gps-ops"], "GPS"), distance: 14, rate: 1000 } },
    ],
  },
  {
    id: "geo",
    title: "The geostationary ring",
    summary: "Satellites that hang still over one spot.",
    chapters: [
      { title: "35,786 km", text: (c) => `${fmtNum(count(c, (i) => c.regime[i] === REGIMES.indexOf("GEO")))} objects in geosynchronous orbit, a ring more than six Earth radii from the centre.`, scene: { filters: { regime: "GEO" }, distance: 26 } },
      { title: "Standing still", text: () => "Speeded up to 1,000×, with the camera turning with the Earth. The ring stays fixed over the same longitudes: each satellite goes round once a day, just as the ground does.", scene: { filters: { regime: "GEO" }, distance: 26, rate: 1000, earthLock: true } },
      { title: "Weather from 36,000 km", text: () => "GOES 18, one of NOAA's geostationary weather satellites, watches the Pacific and the Americas from here, imaging its whole side of the planet every ten minutes.", scene: { filters: { regime: "GEO" }, select: named("GOES 18"), distance: 26 } },
      { title: "Graveyard", text: () => "When they retire, satellites here are boosted a few hundred kilometres higher, out of the busy ring. The fainter objects drifting along it are ones that weren't.", scene: { filters: { regime: "GEO", cats: CATEGORIESMASK(["inactive", "rocket", "debris"]) }, distance: 26 } },
    ],
  },
  {
    id: "debris",
    title: "Three bad days",
    summary: "The events behind a big share of today's debris.",
    chapters: [
      { title: "Fragments", text: (c) => `Every red dot is a tracked fragment: ${fmtNum(count(c, (i) => c.cols.cat[i] === CAT.debris))} of them, each drawn far larger than it is.`, scene: { filters: { cats: CATEGORIESMASK(["debris"]) }, distance: 4.4, shells: true } },
      { title: "11 January 2007", text: (c) => `China's anti-satellite test on Fengyun-1C. ${fmtNum(groupCount(c, "fengyun-1c-debris"))} of its fragments are still cataloged in orbit today.`, scene: { highlight: group(["fengyun-1c-debris"], "Fengyun-1C debris"), distance: 4.4 } },
      { title: "10 February 2009", text: (c) => `Iridium 33 and Cosmos 2251 collide at about 790 km. ${fmtNum(groupCount(c, "iridium-33-debris") + groupCount(c, "cosmos-2251-debris"))} pieces from the two are still tracked.`, scene: { highlight: group(["iridium-33-debris", "cosmos-2251-debris"], "Iridium 33 and Cosmos 2251 debris"), distance: 4.4 } },
      { title: "15 November 2021", text: (c) => `Russia's test on Cosmos 1408, at about 480 km. Lower down, drag cleared it quickly: ${fmtNum(groupCount(c, "cosmos-1408-debris"))} fragments remain cataloged.`, scene: { highlight: group(["cosmos-1408-debris"], "Cosmos 1408 debris"), distance: 4.4 } },
    ],
  },
  {
    id: "mega",
    title: "Megaconstellations",
    summary: "Thousands of satellites built for internet from orbit.",
    chapters: [
      { title: "Starlink", text: (c) => `${fmtNum(groupCount(c, "starlink"))} Starlink satellites, the largest constellation ever flown, mostly at 450–560 km.`, scene: { highlight: group(["starlink"], "Starlink"), distance: 3.6 } },
      { title: "Shells", text: () => "They fly in shells, groups at the same height and tilt. At 60× you can see them sweep around in planes.", scene: { highlight: group(["starlink"], "Starlink"), distance: 3.6, rate: 60 } },
      { title: "OneWeb", text: (c) => `OneWeb's ${fmtNum(groupCount(c, "oneweb"))} satellites fly higher, about 1,200 km, in near-polar orbits.`, scene: { highlight: group(["oneweb"], "OneWeb"), distance: 3.8 } },
      { title: "More coming", text: (c) => `China's Qianfan and Guowang and Amazon's Kuiper have started: ${fmtNum(groupCount(c, "qianfan") + groupCount(c, "hulianwang") + groupCount(c, "kuiper"))} satellites so far.`, scene: { highlight: group(["qianfan", "hulianwang", "kuiper"], "Qianfan, Guowang and Kuiper"), distance: 3.8 } },
    ],
  },
  {
    id: "eo",
    title: "Watching the Earth",
    summary: "The sun-synchronous satellites that photograph the planet.",
    chapters: [
      { title: "Sun-synchronous", text: (c) => `${fmtNum(count(c, (i) => (c.flags[i] & 1) === 1))} objects fly sun-synchronous orbits, tilted just past the poles so they cross each place at the same local time every day.`, scene: { filters: { sso: true }, distance: 4.2 } },
      { title: "Landsat 9", text: () => "Landsat 9 continues a record of the land surface that began in 1972.", scene: { select: named("LANDSAT 9"), follow: "nadir", rate: 30 } },
      { title: "Pole to pole", text: () => "Each orbit is a strip from pole to pole. As the Earth turns underneath, the strips cover the whole planet every couple of weeks.", scene: { select: named("LANDSAT 9"), follow: "free", rate: 300 } },
    ],
  },
  {
    id: "vanguard",
    title: "The oldest satellite",
    summary: "Vanguard 1 has been up since 1958.",
    chapters: [
      { title: "Vanguard 1", text: () => "A 16 cm sphere launched on 17 March 1958, the first satellite to run on solar power. Its radio fell silent in 1964; it is still in orbit.", scene: { select: 5, distance: 3 } },
      { title: "Its orbit", text: () => "An elongated orbit from about 650 to 3,800 km. Up there the air is so thin that it is expected to stay in orbit for centuries.", scene: { select: 5, rate: 120 } },
      { title: "Its generation", text: (c) => `Objects launched before 1970 that are still in orbit: ${fmtNum(byYear(1969)(c).ids.length)}.`, scene: { highlight: byYear(1969), distance: 4.8 } },
    ],
  },
];

function CATEGORIESMASK(ids: string[]) {
  const all = ["station", "visiting", "comms", "navigation", "weather", "earthobs", "science", "payload", "inactive", "rocket", "debris", "unknown"];
  return all.map((k) => ids.includes(k));
}

function applyScene(cat: Catalog, s: Scene) {
  const st = useStore.getState();
  const id = typeof s.select === "function" ? s.select(cat) : (s.select ?? null);
  useStore.setState({
    highlight: s.highlight ? { ...s.highlight(cat), dimOthers: true } : null,
    filters: { ...DEFAULT_FILTERS, ...s.filters },
    earthLock: !!s.earthLock,
    layers: { ...st.layers, shells: !!s.shells, orbits: !!s.orbits },
  });
  if (s.filters) setFilters(s.filters);
  if (s.rate && s.rate !== 1) {
    clock.setRate(s.rate);
    clock.play();
  } else clock.live();
  if (id !== null) {
    select(id, { fly: !s.follow, follow: s.follow ?? null });
  } else {
    select(null);
    if (s.latlon) fly({ kind: "latlon", lat: s.latlon[0], lon: s.latlon[1], distance: s.latlon[2] }, 1.8);
    else fly({ kind: "home", distance: s.distance ?? 4.6 }, 1.8);
  }
}

const readMs = (text: string) => 4000 + text.split(/\s+/).length * 330;

export function StoriesPage() {
  const cat = useCatalog();
  const [story, setStory] = useState<Story | null>(null);
  const [ch, setCh] = useState(0);
  const [auto, setAuto] = useState(true);
  const [voice, setVoice] = useState(false);
  const [progress, setProgress] = useState(0);
  const startRef = useRef(0);
  useRouteMode("story");
  useEffect(() => () => {
    window.speechSynthesis?.cancel();
    useStore.setState({ follow: null, earthLock: false });
    select(null);
    clock.live();
  }, []);

  const text = story && cat ? story.chapters[ch].text(cat) : "";
  const duration = readMs(text);

  useEffect(() => {
    if (!story || !cat) return;
    applyScene(cat, story.chapters[ch].scene);
    startRef.current = performance.now();
    setProgress(0);
    sound.whoosh(1.2);
    if (voice && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(`${story.chapters[ch].title}. ${story.chapters[ch].text(cat)}`);
      u.rate = 0.98;
      window.speechSynthesis.speak(u);
    }
  }, [story, ch, cat, voice]);

  const next = useCallback(() => {
    if (!story) return;
    if (ch < story.chapters.length - 1) setCh((c) => c + 1);
    else setAuto(false);
  }, [story, ch]);

  useEffect(() => {
    if (!story || !auto) return;
    let raf = 0;
    const tick = () => {
      const k = (performance.now() - startRef.current) / duration;
      setProgress(Math.min(1, k));
      if (k >= 1) next();
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [story, ch, auto, duration, next]);

  useEffect(() => {
    if (!story) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setCh((c) => Math.min(story.chapters.length - 1, c + 1));
      if (e.key === "ArrowLeft") setCh((c) => Math.max(0, c - 1));
      if (e.key === "Escape") setStory(null);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [story]);

  if (!story)
    return (
      <Dock title="Stories" lead="Guided tours of the space around Earth. Each one moves the camera, the clock and the filters for you." wide>
        <div className="px-2 pb-2">
          {STORIES.map((s, k) => (
            <button key={s.id} type="button" className="row-hover grid w-full grid-cols-[1.5rem_1fr] gap-2 px-2 py-2.5 text-left" disabled={!cat} onClick={() => (setStory(s), setCh(0), setAuto(true))}>
              <span className="num pt-0.5 text-[12px] text-dim">{k + 1}</span>
              <span>
                <span className="block text-[14px] text-white">{s.title}</span>
                <span className="block text-[12.5px] text-silver">{s.summary}</span>
                <span className="num mt-0.5 block text-[11.5px] text-dim">{s.chapters.length} chapters</span>
              </span>
            </button>
          ))}
        </div>
        <div className="px-4 pb-3">
          <label className="flex items-center gap-2 text-[12.5px] text-silver">
            <input type="checkbox" className="accent-[#38BDF8]" checked={voice} onChange={(e) => setVoice(e.target.checked)} /> Read captions aloud
          </label>
          <Note className="mt-1">Uses your browser&apos;s built-in speech. Numbers in the captions come from the live catalogue.</Note>
        </div>
      </Dock>
    );

  const c = story.chapters[ch];
  return (
    <div data-occlude="bottom" className="pointer-events-auto fixed inset-x-2 bottom-[calc(var(--tb,8rem)+0.5rem)] z-30 sm:inset-x-auto sm:left-1/2 sm:w-[36rem] sm:-translate-x-1/2">
      <div className="panel rise p-5" key={`${story.id}-${ch}`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[12.5px] text-silver">
              {story.title} <span className="num text-dim">{ch + 1} of {story.chapters.length}</span>
            </p>
            <h2 className="display mt-1 text-[24px] font-[300] leading-tight text-white">{c.title}</h2>
          </div>
          <button type="button" className="btn btn-sm btn-ghost" aria-label="Close story" onClick={() => (window.speechSynthesis?.cancel(), setStory(null), useStore.setState({ follow: null, highlight: null, earthLock: false }), select(null), clock.live())}>
            <X size={15} />
          </button>
        </div>
        <p className="mt-2 text-[15px] leading-relaxed text-white/85" aria-live="polite">
          {cat ? c.text(cat) : ""}
        </p>
        <div className="mt-4 flex items-center gap-2">
          <button type="button" className="btn btn-sm" aria-label="Previous chapter" disabled={ch === 0} onClick={() => setCh((x) => x - 1)}>
            <ChevronLeft size={14} />
          </button>
          <button type="button" className="btn btn-sm btn-solid !rounded-full" aria-label={auto ? "Pause the story" : "Play the story"} onClick={() => ((startRef.current = performance.now() - progress * duration), setAuto((v) => !v))}>
            {auto ? <Pause size={13} /> : <Play size={13} />}
          </button>
          <button type="button" className="btn btn-sm" aria-label="Next chapter" disabled={ch === story.chapters.length - 1} onClick={() => setCh((x) => x + 1)}>
            <ChevronRight size={14} />
          </button>
          <div className="mx-2 flex flex-1 gap-1" aria-hidden="true">
            {story.chapters.map((_, k) => (
              <span key={k} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/10">
                <span className={cn("block h-full rounded-full bg-white/80")} style={{ width: k < ch ? "100%" : k === ch ? `${progress * 100}%` : "0%" }} />
              </span>
            ))}
          </div>
          <button type="button" className="btn btn-sm btn-ghost" aria-pressed={voice} aria-label={voice ? "Stop reading aloud" : "Read aloud"} onClick={() => (window.speechSynthesis?.cancel(), setVoice((v) => !v))}>
            {voice ? <Volume2 size={14} /> : <VolumeX size={14} />}
          </button>
        </div>
      </div>
    </div>
  );
}
