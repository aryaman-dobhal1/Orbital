"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Globe2 } from "lucide-react";
import { useCatalog } from "@/lib/hooks/use-orbital";
import { handoff } from "@/state/store";
import { loadLaunches, loadStats, type Launch, type Stats } from "@/lib/catalog/stats";
import type { Catalog } from "@/lib/catalog/catalog";
import { fmtNum } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useRouteMode } from "@/components/shell/use-route-mode";
import { useCodes } from "@/components/panels/object-panel";
import { Note, PageHead, Sheet, Source } from "./dock";

type Milestone = { launch: string; date: string; title: string; text: string; sources: { label: string; url: string }[]; offEarth?: boolean };

const MILESTONES: Milestone[] = [
  {
    launch: "1957-001",
    date: "4 October 1957",
    title: "Sputnik 1",
    text: "The first artificial satellite, launched by the Soviet Union from Baikonur. A polished sphere with four antennas, it beeped on two radio frequencies for three weeks and re-entered in January 1958.",
    sources: [
      { label: "NASA History: Sputnik", url: "https://www.nasa.gov/history/sputnik/" },
      { label: "CelesTrak SATCAT", url: "https://celestrak.org/satcat/table-satcat.php?INTDES=1957-001" },
    ],
  },
  {
    launch: "1958-001",
    date: "1 February 1958 (UTC)",
    title: "Explorer 1",
    text: "The first American satellite. Its cosmic-ray detector, built by James Van Allen's team, found the radiation belts that now carry his name. It re-entered in 1970.",
    sources: [
      { label: "NASA Science: Explorer 1", url: "https://science.nasa.gov/mission/explorer-1/" },
      { label: "CelesTrak SATCAT", url: "https://celestrak.org/satcat/table-satcat.php?INTDES=1958-001" },
    ],
  },
  {
    launch: "1958-002",
    date: "17 March 1958",
    title: "Vanguard 1",
    text: "The first satellite powered by solar cells. Long silent, it is still in orbit: the oldest human-made object in space.",
    sources: [
      { label: "CelesTrak SATCAT: Vanguard 1", url: "https://celestrak.org/satcat/table-satcat.php?CATNR=5" },
      { label: "Wikipedia: Vanguard 1", url: "https://en.wikipedia.org/wiki/Vanguard_1" },
    ],
  },
  {
    launch: "1972-058",
    date: "23 July 1972",
    title: "Landsat 1",
    text: "The first of the Landsat satellites, which together have kept the longest continuous record of Earth's land surface seen from space.",
    sources: [
      { label: "NASA Landsat Science: Landsat 1", url: "https://landsat.gsfc.nasa.gov/satellites/landsat-1/" },
      { label: "NASA NSSDCA", url: "https://nssdc.gsfc.nasa.gov/nmc/spacecraft/display.action?id=1972-058A" },
    ],
  },
  {
    launch: "1978-020",
    date: "22 February 1978",
    title: "Navstar 1, the first GPS satellite",
    text: "The first Block I satellite of what became the Global Positioning System. The system reached full operational capability in 1995.",
    sources: [
      { label: "GPS.gov", url: "https://www.gps.gov/" },
      { label: "CelesTrak SATCAT", url: "https://celestrak.org/satcat/table-satcat.php?INTDES=1978-020" },
    ],
  },
  {
    launch: "1990-037",
    date: "24 April 1990",
    title: "Hubble Space Telescope",
    text: "Carried up by Space Shuttle Discovery on STS-31 and released the next day. Five later shuttle missions repaired and upgraded it in orbit.",
    sources: [
      { label: "NASA Science: Hubble", url: "https://science.nasa.gov/mission/hubble/" },
      { label: "CelesTrak SATCAT", url: "https://celestrak.org/satcat/table-satcat.php?INTDES=1990-037" },
    ],
  },
  {
    launch: "1998-067",
    date: "20 November 1998",
    title: "Zarya, the first ISS module",
    text: "A Proton rocket put the first module of the International Space Station into orbit. Every later module and visiting vehicle has docked to the structure that grew around it.",
    sources: [
      { label: "NASA: International Space Station", url: "https://www.nasa.gov/international-space-station/" },
      { label: "CelesTrak SATCAT", url: "https://celestrak.org/satcat/table-satcat.php?INTDES=1998-067" },
    ],
  },
  {
    launch: "2019-029",
    date: "24 May 2019 (UTC)",
    title: "The first 60 Starlink satellites",
    text: "SpaceX's first batch of 60 Starlink satellites. Within a few years Starlink alone made up more than half of all working satellites.",
    sources: [{ label: "CelesTrak SATCAT", url: "https://celestrak.org/satcat/table-satcat.php?INTDES=2019-029" }],
  },
  {
    launch: "2021-035",
    date: "29 April 2021",
    title: "Tianhe, core of the Tiangong station",
    text: "A Long March 5B launched the core module of China's space station. Two laboratory modules joined it in 2022.",
    sources: [
      { label: "China Manned Space Agency", url: "https://www.cmse.gov.cn/" },
      { label: "CelesTrak SATCAT", url: "https://celestrak.org/satcat/table-satcat.php?INTDES=2021-035" },
    ],
  },
  {
    launch: "2021-130",
    date: "25 December 2021",
    title: "James Webb Space Telescope",
    text: "Launched on an Ariane 5 from Kourou. Webb doesn't orbit the Earth: it circles the Sun near a point 1.5 million km away, so it isn't part of the population on this globe.",
    sources: [{ label: "NASA Science: Webb", url: "https://science.nasa.gov/mission/webb/" }],
    offEarth: true,
  },
];

/** Catalogue ids of objects from one launch (international designator prefix) that are still in orbit. */
function launchObjects(cat: Catalog, launch: string) {
  const ids: number[] = [];
  for (let i = 0; i < cat.n; i++) if (cat.cols.cospar[i].startsWith(launch)) ids.push(cat.cols.id[i]);
  return ids;
}

function YearChart({ stats, year, onYear }: { stats: Stats; year: number; onYear: (y: number) => void }) {
  const data = stats.launchesByYear;
  const max = Math.max(...data.map((d) => d.launches));
  const W = 1000;
  const H = 150;
  const bw = W / data.length;
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H + 20}`} className="w-full" role="group" aria-label="Orbital launches per year. Select a year to list its launches.">
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={0} x2={W} y1={H - f * H} y2={H - f * H} stroke="rgb(234 244 255 / 0.06)" />
        ))}
        <text x={2} y={10} fontSize="11" fill="#5E6B7E">
          {fmtNum(max)} launches
        </text>
        {data.map((d, k) => {
          const h = (d.launches / max) * H;
          const on = d.year === year;
          return (
            <rect key={d.year} x={k * bw + 1} y={H - h} width={Math.max(1, bw - 2)} height={Math.max(1, h)} rx={1.5} fill={on ? "#EAF4FF" : "#38BDF8"} fillOpacity={on ? 1 : 0.65} className="cursor-pointer" tabIndex={0} role="button" aria-label={`${d.year}: ${d.launches} launches`} onClick={() => onYear(d.year)} onKeyDown={(e) => e.key === "Enter" && onYear(d.year)}>
              <title>{`${d.year}: ${fmtNum(d.launches)} launches, ${fmtNum(d.payloads)} payloads`}</title>
            </rect>
          );
        })}
        {data
          .filter((d) => d.year % 10 === 0)
          .map((d) => (
            <text key={d.year} x={data.findIndex((x) => x.year === d.year) * bw} y={H + 15} fontSize="11" fill="#5E6B7E">
              {d.year}
            </text>
          ))}
      </svg>
    </div>
  );
}

export function LaunchesPage() {
  const cat = useCatalog();
  const codes = useCodes();
  const router = useRouter();
  const [launches, setLaunches] = useState<Launch[] | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [year, setYear] = useState(() => new Date().getUTCFullYear());
  useRouteMode("explore");
  useEffect(() => {
    loadLaunches().then((d) => setLaunches(d.launches), () => setLaunches([]));
    loadStats().then(setStats, () => {});
  }, []);
  const byId = useMemo(() => new Map((launches ?? []).map((l) => [l.id, l])), [launches]);
  const ofYear = useMemo(() => (launches ?? []).filter((l) => l.date.startsWith(String(year))).sort((a, b) => b.date.localeCompare(a.date)), [launches, year]);

  const showOnGlobe = (launch: string, label: string) => {
    if (!cat) return;
    const ids = launchObjects(cat, launch);
    if (!ids.length) return;
    handoff.highlight({ label, ids, dimOthers: true });
    router.push("/");
  };

  const total = stats?.totals.launches ?? launches?.length ?? 0;
  const yd = stats?.launchesByYear.find((d) => d.year === year);

  return (
    <Sheet>
      <PageHead title="Launch archive">
        <span className="num text-white">{fmtNum(total)}</span> launches have reached orbit since 1957. A few of them changed what the sky around Earth looks like.
      </PageHead>

      <section aria-labelledby="milestones">
        <h2 id="milestones" className="display mb-5 text-[20px] text-white">
          Milestones
        </h2>
        <ol className="relative border-l border-line pl-6">
          {MILESTONES.map((m) => {
            const l = byId.get(m.launch);
            const inOrbit = cat ? launchObjects(cat, m.launch).length : 0;
            return (
              <li key={m.launch} className="relative mb-8 max-w-[44rem]">
                <span className="absolute -left-[29px] top-[7px] h-2 w-2 rounded-full bg-white/80 ring-4 ring-space" />
                <p className="num text-[13px] text-silver">{m.date}</p>
                <h3 className="mt-0.5 text-[18px] text-white">{m.title}</h3>
                <p className="mt-1.5 text-[14.5px] leading-relaxed text-silver">{m.text}</p>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
                  {m.offEarth ? (
                    <span className="text-[12.5px] text-dim">Not in Earth orbit</span>
                  ) : inOrbit > 0 ? (
                    <button type="button" className="btn btn-sm" onClick={() => showOnGlobe(m.launch, m.title)}>
                      <Globe2 size={12} /> {fmtNum(inOrbit)} {inOrbit === 1 ? "object" : "objects"} from this launch still in orbit
                    </button>
                  ) : (
                    <span className="text-[12.5px] text-dim">{l ? (l.objects === 1 ? "The one cataloged object from this launch has re-entered" : `All ${l.objects} cataloged objects from this launch have re-entered`) : "Nothing from this launch is still in orbit"}</span>
                  )}
                  {m.sources.map((s) => (
                    <Source key={s.url} href={s.url}>
                      {s.label}
                    </Source>
                  ))}
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <section aria-labelledby="by-year" className="mt-10">
        <h2 id="by-year" className="display mb-1 text-[20px] text-white">
          Every year
        </h2>
        <p className="mb-4 max-w-[44rem] text-[14px] text-silver">Launches that reached orbit each year. The 1960s–80s peak is the Soviet programme; the recent climb is mostly commercial broadband constellations. Select a year.</p>
        {stats && <YearChart stats={stats} year={year} onYear={setYear} />}
        <div className="mt-6 flex items-baseline justify-between gap-4">
          <h3 className="num text-[18px] text-white">{year}</h3>
          <span className="num text-[13px] text-silver">
            {yd ? `${fmtNum(yd.launches)} launches, ${fmtNum(yd.payloads)} payloads` : `${ofYear.length} launches`}
          </span>
        </div>
        <div className="panel mt-3 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead className="border-b border-line text-[12px] text-silver">
              <tr>
                <th className="px-3 py-2 font-normal">Date</th>
                <th className="px-3 py-2 font-normal">Payloads</th>
                <th className="px-3 py-2 font-normal">Owner</th>
                <th className="px-3 py-2 font-normal">Site</th>
                <th className="px-3 py-2 text-right font-normal">In orbit</th>
              </tr>
            </thead>
            <tbody>
              {ofYear.slice(0, 400).map((l) => (
                <tr key={l.id} className="border-b border-line/60">
                  <td className="num whitespace-nowrap px-3 py-2 text-silver">{l.date}</td>
                  <td className="px-3 py-2 text-white">
                    <span className="line-clamp-2">
                      {l.payloads.slice(0, 3).join(", ") || <span className="text-dim">No payload cataloged</span>}
                      {l.payloads.length > 3 && <span className="text-dim"> and {l.payloads.length - 3} more</span>}
                    </span>
                    <span className="num block text-[11.5px] text-dim">{l.id}</span>
                  </td>
                  <td className="max-w-[12rem] truncate px-3 py-2 text-silver">{codes?.owners[l.owner] ?? l.owner}</td>
                  <td className="max-w-[14rem] truncate px-3 py-2 text-silver">{codes?.sites[l.site] ?? l.site}</td>
                  <td className="px-3 py-2 text-right">
                    {l.onOrbit > 0 ? (
                      <button type="button" className={cn("num text-[13px] text-blue hover:text-white")} onClick={() => showOnGlobe(l.id, `Launch ${l.id}`)} title="Show on the globe">
                        {fmtNum(l.onOrbit)} of {fmtNum(l.objects)}
                      </button>
                    ) : (
                      <span className="num text-dim">0 of {fmtNum(l.objects)}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {launches && ofYear.length === 0 && <p className="px-4 py-6 text-center text-[14px] text-silver">No launches recorded for {year}.</p>}
        </div>
        <Note className="mt-4 max-w-2xl">
          Launches are grouped by international designator from the CelesTrak SATCAT, which counts only launches that put something in orbit. Failed launches aren&apos;t included. &quot;In orbit&quot; counts every cataloged object from the launch, including rocket stages and debris.
        </Note>
      </section>
    </Sheet>
  );
}
