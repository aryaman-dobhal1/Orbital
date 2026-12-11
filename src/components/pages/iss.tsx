"use client";

import Link from "next/link";
import { useEffect, useMemo } from "react";
import { Eye } from "lucide-react";
import { useCatalog, useSelectedState, useSimTime } from "@/lib/hooks/use-orbital";
import { fly, select, useStore } from "@/state/store";
import { CSS_ID, ISS_ID } from "@/lib/catalog/schema";
import { stateAt, elementAgeDays, freshness, type SatRec } from "@/lib/orbit/sgp4";
import { inShadow, sunTemeKm } from "@/lib/orbit/frames";
import { fmtCountdown, fmtLat, fmtLon, fmtNum, fmtUtc } from "@/lib/format";
import { useRouteMode } from "@/components/shell/use-route-mode";
import { FollowControls, Row } from "@/components/panels/object-panel";
import { Block, Dock, Figure, Note, Source } from "./dock";

/** Next shadow entry or exit after t, found by stepping SGP4 a minute at a time and bisecting to 1 s. */
export function nextShadowChange(rec: SatRec, t: number) {
  const dark = (ms: number) => {
    const s = stateAt(rec, ms);
    return s ? inShadow(s.r, sunTemeKm(ms)) : null;
  };
  const d0 = dark(t);
  if (d0 === null) return null;
  for (let k = 1; k <= 120; k++) {
    const t1 = t + k * 60_000;
    if (dark(t1) !== d0) {
      let lo = t1 - 60_000;
      let hi = t1;
      while (hi - lo > 1000) {
        const mid = (lo + hi) / 2;
        if (dark(mid) === d0) lo = mid;
        else hi = mid;
      }
      return { at: hi, entering: !d0 };
    }
  }
  return null;
}

const FACTS: [string, string][] = [
  ["Mass", "419,725 kg"],
  ["End to end", "109 m"],
  ["Pressurised volume", "1,005 m³"],
  ["Habitable volume", "388 m³, without visiting vehicles"],
  ["First module launched", "Zarya, 20 November 1998"],
  ["Crewed without a break since", "2 November 2000"],
];

export function IssPage() {
  const cat = useCatalog();
  const selected = useStore((s) => s.selected);
  const station = selected === CSS_ID ? CSS_ID : ISS_ID;
  useRouteMode("explore");
  useEffect(() => {
    if (!cat) return;
    useStore.setState({ introDone: true, track: { past: 46, future: 93 } });
    if (useStore.getState().selected !== CSS_ID) select(ISS_ID, { fly: true });
  }, [cat]);
  useEffect(() => () => void useStore.setState({ follow: null }), []);

  const s = useSelectedState(4);
  const t = useSimTime(2);
  const i = cat ? cat.indexOf(station) : -1;
  const rec = i >= 0 ? cat!.satrec(i) : null;
  // Recomputed every 10 s of simulated time; the countdown in between is just arithmetic.
  const bucket = Math.floor(t / 10_000);
  const shadow = useMemo(() => (rec ? nextShadowChange(rec, bucket * 10_000) : null), [rec, bucket]);
  if (!cat || i < 0) return <Dock title="International Space Station" lead="Loading the catalogue…">{null}</Dock>;

  const period = cat.period[i];
  const perDay = 1440 / period;
  const age = elementAgeDays(cat.cols.epoch[i], t);
  const fr = freshness(age);
  const live = s && selected === station;
  const dark = live ? inShadow(s.r, sunTemeKm(t)) : false;
  const isIss = station === ISS_ID;

  return (
    <Dock
      title={isIss ? "International Space Station" : "Tiangong space station"}
      lead={isIss ? "Where the station is right now, computed in your browser from its latest public orbital elements." : "China's space station, crewed since 2021, computed the same way from public elements."}
    >
      <Block>
        <div className="flex gap-1">
          <button type="button" className="btn btn-sm" aria-pressed={isIss} onClick={() => select(ISS_ID, { fly: true })}>
            ISS
          </button>
          <button type="button" className="btn btn-sm" aria-pressed={!isIss} onClick={() => select(CSS_ID, { fly: true })}>
            Tiangong
          </button>
          <button type="button" className="btn btn-sm btn-ghost ml-auto" onClick={() => fly({ kind: "object", id: station })}>
            Centre
          </button>
        </div>
      </Block>

      <Block title="Calculated now" aside={<span className="chip">SGP4 prediction</span>}>
        {live ? (
          <>
            <div className="grid grid-cols-2 gap-x-4 gap-y-3">
              <Figure value={fmtNum(s.alt, 1)} label="km above the surface" />
              <Figure value={fmtNum(s.speed * 3600, 0)} label="km/h orbital speed" />
              <Figure small value={`${fmtLat(s.lat, 2)}`} label="latitude below" />
              <Figure small value={`${fmtLon(s.lon, 2)}`} label="longitude below" />
            </div>
            <div className="mt-3">
              <Row k="Lighting" v={dark ? "In Earth's shadow" : "In sunlight"} tone={dark ? "text-silver" : "text-white"} />
              {shadow && <Row k={shadow.entering ? "Orbital sunset in" : "Orbital sunrise in"} v={fmtCountdown(shadow.at - t)} />}
              <Row k="One orbit takes" v={`${fmtNum(period, 1)} min`} />
              <Row k="Element age" v={`${age.toFixed(1)} days`} tone={fr.level === "fresh" ? "text-white" : fr.level === "aging" ? "text-silver" : "text-amber"} />
            </div>
          </>
        ) : (
          <p className="text-[12.5px] text-silver">Propagating…</p>
        )}
        <Note className="mt-2">This is a prediction from public tracking elements, accurate to a few kilometres near the element epoch. It is not telemetry from the station.</Note>
      </Block>

      <Block title="Camera">
        <FollowControls id={station} />
      </Block>

      <Block title="See it from the ground">
        <p className="text-[12.5px] leading-relaxed text-silver">The station is often one of the brightest things in the night sky, a steady light crossing in a few minutes. It is only visible when it is sunlit and your sky is dark.</p>
        <Link href={`/passes?sat=${station}`} className="btn btn-sm btn-solid mt-2.5">
          <Eye size={13} /> Find passes over you
        </Link>
      </Block>

      <Block title="Why it doesn't fall">
        <p className="text-[12.5px] leading-relaxed text-silver">
          It is falling, all the time. It moves sideways fast enough that the ground curves away beneath it as quickly as it drops. At this height that takes about {live ? fmtNum(s.speed, 2) : "7.7"} km/s, so it goes round {fmtNum(perDay, 1)} times a day and the crew sees about {Math.round(perDay)} sunrises.
        </p>
        <p className="mt-2 text-[12.5px] leading-relaxed text-silver">There is still a trace of air at this altitude. It slowly drags the orbit down, so the station fires its engines every few weeks or months to climb back up.</p>
      </Block>

      {isIss && (
        <Block title="Fixed facts" aside={<span className="chip">From NASA</span>}>
          {FACTS.map(([k, v]) => (
            <Row key={k} k={k} v={v} />
          ))}
          <div className="mt-2 flex flex-col gap-1">
            <Source href="https://www.nasa.gov/international-space-station/space-station-facts-and-figures/">NASA: Space station facts and figures</Source>
            <Source href="https://www.nasa.gov/international-space-station/">NASA: International Space Station</Source>
          </div>
          <Note className="mt-2">Mass and volumes change as modules and vehicles come and go. Crew numbers change too, so Orbital doesn&apos;t show them.</Note>
        </Block>
      )}
      {!isIss && (
        <Block title="Sources">
          <div className="flex flex-col gap-1">
            <Source href="https://www.cmse.gov.cn/">China Manned Space Agency</Source>
            <Source href="https://celestrak.org/satcat/table-satcat.php?CATNR=48274">CelesTrak SATCAT record</Source>
          </div>
        </Block>
      )}
      <Block>
        <Note>
          Elements epoch {fmtUtc(cat.cols.epoch[i])} UTC. Model enlarged so it&apos;s visible; the orbit and planet are to scale.
        </Note>
      </Block>
    </Dock>
  );
}
