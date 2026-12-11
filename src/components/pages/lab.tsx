"use client";

import { useEffect, useState } from "react";
import { fly, simNow, useStore } from "@/state/store";
import { RE, ssoInclination } from "@/lib/orbit/elements";
import { labSummary, type LabElements } from "@/lib/orbit/lab";
import { fmtNum } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useRouteMode } from "@/components/shell/use-route-mode";
import { Row } from "@/components/panels/object-panel";
import { Block, Dock, Note } from "./dock";

type Shape = { perigee: number; apogee: number; inc: number; raan: number; argp: number };

const PRESETS: { label: string; shape: () => Shape; note: string }[] = [
  { label: "Space station", shape: () => ({ perigee: 415, apogee: 425, inc: 51.6, raan: 40, argp: 0 }), note: "Low, nearly circular, tilted 51.6° so launches from Baikonur can reach it." },
  { label: "Sun-synchronous", shape: () => ({ perigee: 700, apogee: 705, inc: Math.round(ssoInclination(RE + 702) * 10) / 10, raan: 100, argp: 0 }), note: "The inclination that makes the orbit turn once a year with the Sun." },
  { label: "GPS", shape: () => ({ perigee: 20180, apogee: 20180, inc: 55, raan: 60, argp: 0 }), note: "Medium orbit, two laps a day." },
  { label: "Molniya", shape: () => ({ perigee: 600, apogee: 39700, inc: 63.4, raan: 330, argp: 270 }), note: "At 63.4° the apogee stays put over the north, so the satellite hangs there for hours." },
  { label: "Transfer to GEO", shape: () => ({ perigee: 250, apogee: 35786, inc: 27, raan: 0, argp: 180 }), note: "The path a rocket's upper stage leaves a satellite on, on its way to geostationary orbit." },
  { label: "Geostationary", shape: () => ({ perigee: 35786, apogee: 35786, inc: 0, raan: 0, argp: 0 }), note: "One lap per sidereal day over the equator: it seems to hang still." },
];

function toElements(s: Shape, epoch: number): LabElements {
  const rp = RE + s.perigee;
  const ra = RE + Math.max(s.apogee, s.perigee);
  return { a: (rp + ra) / 2, e: (ra - rp) / (ra + rp), i: s.inc, raan: s.raan, argp: s.argp, m0: 0, epoch };
}

function Slider({ label, value, min, max, step, unit, onChange, log }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void; log?: boolean }) {
  // Altitudes use a log scale so both 300 km and 36,000 km are easy to set.
  const toPos = (v: number) => (log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min));
  const fromPos = (p: number) => (log ? min * Math.pow(max / min, p) : min + p * (max - min));
  return (
    <label className="block py-1.5">
      <span className="flex items-baseline justify-between">
        <span className="text-[12.5px] text-silver">{label}</span>
        <span className="num text-[13px] text-white">
          {fmtNum(value, step < 1 ? 1 : 0)} <span className="text-dim">{unit}</span>
        </span>
      </span>
      <input
        type="range"
        className="slider w-full"
        min={0}
        max={1000}
        value={Math.round(toPos(value) * 1000)}
        onChange={(e) => {
          const v = fromPos(Number(e.target.value) / 1000);
          onChange(Math.round(v / step) * step);
        }}
        aria-label={label}
      />
    </label>
  );
}

export function LabPage() {
  const [shape, setShape] = useState<Shape>(PRESETS[0].shape());
  const [preset, setPreset] = useState(0);
  const lab = useStore((s) => s.lab);
  useRouteMode("explore");

  // Epoch is "now" in simulated time when the shape changes; the craft starts at perigee.
  useEffect(() => {
    useStore.setState({ lab: toElements(shape, simNow()), introDone: true });
  }, [shape]);
  useEffect(() => {
    fly({ kind: "home", distance: 5 }, 1.2);
    return () => useStore.setState({ lab: null });
  }, []);

  const set = (patch: Partial<Shape>) => {
    setPreset(-1);
    setShape((s) => {
      const n = { ...s, ...patch };
      if (patch.perigee !== undefined && n.apogee < n.perigee) n.apogee = n.perigee;
      if (patch.apogee !== undefined && n.perigee > n.apogee) n.perigee = n.apogee;
      return n;
    });
  };
  const sum = lab ? labSummary(lab) : null;
  const sso = sum && Math.abs(sum.raanDotDeg - 0.9856) < 0.05;
  const far = Math.max(shape.apogee, shape.perigee);

  return (
    <Dock title="Simulation lab" lead={<>Shape your own orbit and watch it move. <span className="text-violet">Everything here is hypothetical</span>; nothing on this page is real tracking.</>} wide>
      <Block title="Start from">
        <div className="flex flex-wrap gap-1">
          {PRESETS.map((p, k) => (
            <button
              key={p.label}
              type="button"
              className="btn btn-sm"
              aria-pressed={preset === k}
              onClick={() => {
                setPreset(k);
                const s = p.shape();
                setShape(s);
                fly({ kind: "home", distance: Math.max(3.2, Math.min(32, ((RE + s.apogee) / 6371) * 3.6)) }, 1.4);
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
        {preset >= 0 && <Note className="mt-2">{PRESETS[preset].note}</Note>}
      </Block>
      <Block title="Shape">
        <Slider label="Lowest point (perigee)" value={shape.perigee} min={150} max={60000} step={10} unit="km" log onChange={(v) => set({ perigee: v })} />
        <Slider label="Highest point (apogee)" value={shape.apogee} min={150} max={60000} step={10} unit="km" log onChange={(v) => set({ apogee: v })} />
        <Slider label="Tilt to the equator (inclination)" value={shape.inc} min={0} max={180} step={0.1} unit="°" onChange={(v) => set({ inc: v })} />
        <Slider label="Where it crosses the equator northbound" value={shape.raan} min={0} max={359} step={1} unit="°" onChange={(v) => set({ raan: v })} />
        <Slider label="Where the lowest point sits in the orbit" value={shape.argp} min={0} max={359} step={1} unit="°" onChange={(v) => set({ argp: v })} />
      </Block>
      {sum && (
        <Block title="What that gives you">
          <Row k="One orbit takes" v={sum.period > 120 ? `${fmtNum(sum.period / 60, 2)} h` : `${fmtNum(sum.period, 1)} min`} />
          <Row k="Speed at the lowest point" v={`${fmtNum(sum.vPerigee, 2)} km/s`} />
          <Row k="Speed at the highest point" v={`${fmtNum(sum.vApogee, 2)} km/s`} />
          <Row k="Orbit plane turns" v={`${sum.raanDotDeg >= 0 ? "+" : ""}${fmtNum(sum.raanDotDeg, 3)}° a day`} tone={sso ? "text-amber" : undefined} />
          {lab && lab.e > 0.01 && <Row k="Lowest point drifts" v={`${sum.argpDotDeg >= 0 ? "+" : ""}${fmtNum(sum.argpDotDeg, 3)}° a day`} />}
          <ul className="mt-2 space-y-1.5 text-[12.5px] leading-relaxed text-silver">
            {sso && <li className="text-amber">This orbit is sun-synchronous: its plane keeps pace with the Sun, about 0.986° a day.</li>}
            {Math.abs(sum.period - 1436.07) < 3 && shape.inc < 1 && <li>Geostationary: it keeps pace with the turning Earth and stays over one spot.</li>}
            {shape.perigee < 200 && <li className="text-red">The lowest point dips into enough air that drag would bring this down within days.</li>}
            {shape.perigee >= 200 && shape.perigee < 350 && <li className="text-amber">At this height drag would pull the orbit down within months without engine burns.</li>}
            {shape.inc > 90 && <li>An inclination above 90° means it orbits against the Earth&apos;s spin (retrograde).</li>}
            {far > 35786 * 1.2 && <li>The highest point is beyond geostationary altitude.</li>}
          </ul>
        </Block>
      )}
      <Block title="How it's simulated">
        <Note>
          Two-body motion with the slow turning caused by the Earth&apos;s equatorial bulge (J2). Real satellites also feel air drag, the Moon, the Sun and sunlight pressure, so a real orbit like this one would slowly drift from what you see. Drag isn&apos;t simulated, so even a very low orbit stays up here.
        </Note>
      </Block>
      <div className={cn("px-4 pb-1 text-[11px] text-violet", !lab && "hidden")}>Drawn in violet so it can&apos;t be mistaken for a tracked object.</div>
    </Dock>
  );
}
