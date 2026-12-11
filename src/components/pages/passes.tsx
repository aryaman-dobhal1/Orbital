"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Bell, BellRing, LocateFixed, MapPin, Play, Search } from "lucide-react";
import { useCatalog, useSimTime } from "@/lib/hooks/use-orbital";
import { clock, fly, select, simNow, useStore, type ObserverLoc } from "@/state/store";
import { CSS_ID, ISS_ID } from "@/lib/catalog/schema";
import { loadCities, type City } from "@/lib/catalog/stats";
import { engine } from "@/lib/orbit/engine";
import { compass, PASS_KIND_LABEL, type Pass } from "@/lib/orbit/passes";
import { formatLatLon, parseCoordinates } from "@/lib/geo";
import { fmtCountdown } from "@/lib/format";
import { cn } from "@/lib/cn";
import { sound } from "@/lib/sound";
import { useRouteMode } from "@/components/shell/use-route-mode";
import { SearchBox } from "@/components/panels/left-panel";
import { Block, Dock, Note, Segmented } from "./dock";

const QUICK = [
  { id: ISS_ID, label: "ISS" },
  { id: CSS_ID, label: "Tiangong" },
  { id: 20580, label: "Hubble" },
];

const KIND_TONE: Record<Pass["kind"], string> = {
  visible: "text-white",
  daylight: "text-silver",
  eclipsed: "text-silver",
  low: "text-dim",
};

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
const timeFmtS = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" });

function tzLabel() {
  const off = -new Date().getTimezoneOffset() / 60;
  return `UTC${off >= 0 ? "+" : "−"}${Math.abs(off)}`;
}

/* ── Location ─────────────────────────────────────────────── */

function LocationPicker({ observer }: { observer: ObserverLoc | null }) {
  const [q, setQ] = useState("");
  const [cities, setCities] = useState<City[] | null>(null);
  const [geoState, setGeoState] = useState<"idle" | "busy" | "error">("idle");
  const [geoMsg, setGeoMsg] = useState("");
  useEffect(() => {
    loadCities().then((c) => setCities(c.rows), () => setCities([]));
  }, []);
  const coords = parseCoordinates(q);
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!cities || s.length < 2 || coords) return [];
    return cities.filter((c) => c[0].toLowerCase().startsWith(s)).slice(0, 8);
  }, [cities, q, coords]);
  const set = (o: ObserverLoc) => {
    useStore.setState({ observer: o, pass: null });
    fly({ kind: "latlon", lat: o.lat, lon: o.lon, distance: 2.6 });
    setQ("");
    sound.select();
  };
  return (
    <div>
      {observer && (
        <div className="mb-2.5 flex items-center gap-2">
          <MapPin size={14} className="shrink-0 text-amber" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] text-white">{observer.name}</p>
            <p className="num text-[11.5px] text-dim">{formatLatLon(observer.lat, observer.lon)}</p>
          </div>
        </div>
      )}
      <div className="relative">
        <label className="relative block">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-dim" />
          <input className="field !pl-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder={observer ? "Change: city or coordinates" : "City, or coordinates like 28.6, 77.2"} aria-label="Search for a city or type coordinates" />
        </label>
        {(matches.length > 0 || coords) && (
          <div className="popover panel absolute inset-x-0 top-full z-10 mt-1 p-1">
            {coords && (
              <button type="button" className="row-hover block w-full px-2.5 py-1.5 text-left text-[12.5px] text-white" onClick={() => set({ ...coords, elevation: 0, name: formatLatLon(coords.lat, coords.lon) })}>
                Use {formatLatLon(coords.lat, coords.lon)}
              </button>
            )}
            {matches.map((c) => (
              <button key={`${c[0]}-${c[2]}-${c[3]}`} type="button" className="row-hover flex w-full items-baseline justify-between gap-2 px-2.5 py-1.5 text-left" onClick={() => set({ lat: c[2], lon: c[3], elevation: c[4] || 0, name: `${c[0]}, ${c[1]}` })}>
                <span className="text-[12.5px] text-white">{c[0]}</span>
                <span className="truncate text-[11.5px] text-dim">{c[1]}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <button
        type="button"
        className="btn btn-sm mt-2"
        disabled={geoState === "busy"}
        onClick={() => {
          if (!navigator.geolocation) {
            setGeoState("error");
            setGeoMsg("This browser can't share its location. Search for a city instead.");
            return;
          }
          setGeoState("busy");
          navigator.geolocation.getCurrentPosition(
            (p) => {
              setGeoState("idle");
              // Rounded to about 1 km: enough for pass times, and the exact spot never leaves the browser.
              const lat = Math.round(p.coords.latitude * 100) / 100;
              const lon = Math.round(p.coords.longitude * 100) / 100;
              set({ lat, lon, elevation: p.coords.altitude ?? 0, name: "My location" });
            },
            (e) => {
              setGeoState("error");
              setGeoMsg(e.code === e.PERMISSION_DENIED ? "Location access was refused. Search for a city instead." : "Couldn't get your location. Search for a city instead.");
            },
            { timeout: 10_000, maximumAge: 600_000 },
          );
        }}
      >
        <LocateFixed size={12} /> {geoState === "busy" ? "Locating…" : "Use my location"}
      </button>
      {geoState === "error" && <p className="mt-1.5 text-[11.5px] text-amber">{geoMsg}</p>}
      <Note className="mt-2">Your location is saved in this browser only and is never sent anywhere. Predictions are computed on your device.</Note>
    </div>
  );
}

/* ── Sky plot ─────────────────────────────────────────────── */

export function SkyPlot({ pass, now, size = 236 }: { pass: Pass; now?: number; size?: number }) {
  const R = size / 2 - 16;
  const c = size / 2;
  const xy = (az: number, el: number) => {
    const r = ((90 - Math.max(0, el)) / 90) * R;
    const a = (az * Math.PI) / 180;
    return [c + r * Math.sin(a), c - r * Math.cos(a)] as const;
  };
  // Split the path into sunlit and shadowed runs.
  const runs: { lit: boolean; pts: string }[] = [];
  for (const p of pass.path) {
    const [x, y] = xy(p.az, p.el);
    const last = runs.at(-1);
    if (!last || last.lit !== p.sunlit) {
      const prev = last ? last.pts.split(" ").at(-1) : null;
      runs.push({ lit: p.sunlit, pts: (prev ? prev + " " : "") + `${x.toFixed(1)},${y.toFixed(1)}` });
    } else last.pts += ` ${x.toFixed(1)},${y.toFixed(1)}`;
  }
  const cur = now !== undefined && now >= pass.rise && now <= pass.set ? pass.path.reduce((b, p) => (Math.abs(p.t - now) < Math.abs(b.t - now) ? p : b)) : null;
  const [rx, ry] = xy(pass.riseAz, 0);
  const [mx, my] = xy(pass.maxAz, pass.maxEl);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="mx-auto block w-full max-w-[260px]" role="img" aria-label={`Sky plot: rises in the ${compass(pass.riseAz)}, highest ${Math.round(pass.maxEl)}° in the ${compass(pass.maxAz)}, sets in the ${compass(pass.setAz)}`}>
      {[0, 30, 60].map((el) => (
        <circle key={el} cx={c} cy={c} r={((90 - el) / 90) * R} fill="none" stroke="rgb(234 244 255 / 0.12)" strokeWidth={el === 0 ? 1.2 : 0.8} />
      ))}
      <line x1={c - R} y1={c} x2={c + R} y2={c} stroke="rgb(234 244 255 / 0.07)" />
      <line x1={c} y1={c - R} x2={c} y2={c + R} stroke="rgb(234 244 255 / 0.07)" />
      {(
        [
          ["N", 0],
          ["E", 90],
          ["S", 180],
          ["W", 270],
        ] as const
      ).map(([l, az]) => {
        const a = (az * Math.PI) / 180;
        return (
          <text key={l} x={c + (R + 9) * Math.sin(a)} y={c - (R + 9) * Math.cos(a) + 3.5} textAnchor="middle" fontSize="10" fill="#93A3B8">
            {l}
          </text>
        );
      })}
      <text x={c + 3} y={c - ((90 - 30) / 90) * R - 2} fontSize="8.5" fill="#5E6B7E">
        30°
      </text>
      <text x={c + 3} y={c - ((90 - 60) / 90) * R - 2} fontSize="8.5" fill="#5E6B7E">
        60°
      </text>
      {runs.map((r, k) => (
        <polyline key={k} points={r.pts} fill="none" stroke={r.lit ? "#FFB547" : "#A78BFA"} strokeWidth={r.lit ? 2.2 : 1.6} strokeDasharray={r.lit ? undefined : "3 3"} strokeLinecap="round" />
      ))}
      <circle cx={rx} cy={ry} r={3} fill="#EAF4FF" />
      <circle cx={mx} cy={my} r={2.5} fill="none" stroke="#EAF4FF" />
      {cur && <circle cx={xy(cur.az, cur.el)[0]} cy={xy(cur.az, cur.el)[1]} r={4.5} fill="#38BDF8" stroke="#03050A" strokeWidth={1.5} />}
    </svg>
  );
}

/* ── Reminders ────────────────────────────────────────────── */

const reminders = new Map<number, ReturnType<typeof setTimeout>>();

function useReminder(pass: Pass, name: string, place: string) {
  const [on, setOn] = useState(() => reminders.has(pass.rise));
  const toggle = async () => {
    if (reminders.has(pass.rise)) {
      clearTimeout(reminders.get(pass.rise));
      reminders.delete(pass.rise);
      setOn(false);
      return;
    }
    if (!("Notification" in window)) return alert("This browser doesn't support notifications.");
    const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (perm !== "granted") return;
    const start = pass.visible?.start ?? pass.rise;
    const lead = 5 * 60_000;
    // Wall-clock reminder: only meaningful at real time, so it uses Date.now(), not the simulated clock.
    const wait = Math.max(0, start - lead - Date.now());
    reminders.set(
      pass.rise,
      setTimeout(() => {
        reminders.delete(pass.rise);
        new Notification(`${name} passes over ${place} in 5 minutes`, { body: `Look ${compass(pass.riseAz)}. Highest point ${Math.round(pass.maxEl)}° up in the ${compass(pass.maxAz)}.`, tag: `pass-${pass.rise}` });
      }, wait),
    );
    setOn(true);
  };
  return { on, toggle };
}

/* ── Pass list and detail ─────────────────────────────────── */

function PassRow({ pass, active, onPick }: { pass: Pass; active: boolean; onPick: () => void }) {
  const start = pass.visible?.start ?? pass.rise;
  return (
    <button type="button" className={cn("row-hover grid w-full grid-cols-[1fr_auto] items-center gap-x-3 px-2 py-2 text-left", active && "bg-white/[0.06]")} aria-current={active} onClick={onPick}>
      <span>
        <span className="num block text-[13px] text-white">
          {dayFmt.format(start)}, {timeFmt.format(start)}
        </span>
        <span className={cn("block text-[11.5px]", KIND_TONE[pass.kind])}>{PASS_KIND_LABEL[pass.kind]}</span>
      </span>
      <span className="text-right">
        <span className="num block text-[13px] text-white">{Math.round(pass.maxEl)}°</span>
        <span className="num block text-[11.5px] text-dim">{Math.round(pass.duration / 60)} min</span>
      </span>
    </button>
  );
}

function PassDetail({ pass, name, observer }: { pass: Pass; name: string; observer: ObserverLoc }) {
  const t = useSimTime(2);
  const { on, toggle } = useReminder(pass, name, observer.name);
  const startV = pass.visible?.start ?? pass.rise;
  const upcoming = t < pass.rise;
  const during = t >= pass.rise && t <= pass.set;
  const rows: [string, number, number, number][] = [
    ["Rises", pass.rise, pass.riseAz, 0],
    ["Highest", pass.max, pass.maxAz, pass.maxEl],
    ["Sets", pass.set, pass.setAz, 0],
  ];
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <p className={cn("text-[12.5px]", KIND_TONE[pass.kind])}>{PASS_KIND_LABEL[pass.kind]}</p>
        <p className="num text-[12.5px] text-silver">{upcoming ? <>in <span className="text-white">{fmtCountdown(pass.rise - t)}</span></> : during ? <span className="text-blue">overhead now</span> : "passed"}</p>
      </div>
      <SkyPlot pass={pass} now={t} />
      <table className="mt-1 w-full text-[12px]">
        <tbody>
          {rows.map(([k, at, az, el]) => (
            <tr key={k} className="border-t border-line">
              <td className="py-1.5 text-silver">{k}</td>
              <td className="num py-1.5 text-white">{timeFmtS.format(at)}</td>
              <td className="num py-1.5 text-right text-silver">
                {el ? `${Math.round(el)}° up, ` : ""}
                {compass(az)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {pass.visible ? (
        <Note className="mt-2">
          Could be seen from {timeFmtS.format(pass.visible.start)} to {timeFmtS.format(pass.visible.end)}: it is sunlit then, your sky is dark and it is more than 10° up. Solid amber on the plot is sunlit, dashed violet is in Earth&apos;s shadow (invisible).
        </Note>
      ) : (
        <Note className="mt-2">
          {pass.kind === "daylight" ? "Your sky is too bright during this pass. It is above the horizon but can't be seen by eye." : pass.kind === "eclipsed" ? "The satellite is in Earth's shadow while it is up, so it reflects no sunlight and can't be seen." : "It never climbs more than 10° above the horizon, where buildings, trees and haze hide it."}
        </Note>
      )}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <button
          type="button"
          className="btn btn-sm btn-solid"
          onClick={() => {
            useStore.setState({ pass, earthLock: true });
            fly({ kind: "latlon", lat: observer.lat, lon: observer.lon, distance: 1.9 }, 1.4);
            clock.jump(pass.rise - 60_000);
            clock.setRate(10);
            clock.play();
            sound.whoosh(1);
          }}
        >
          <Play size={12} /> Replay at 10×
        </button>
        <button type="button" className="btn btn-sm" onClick={() => (useStore.setState({ pass, earthLock: true }), fly({ kind: "latlon", lat: observer.lat, lon: observer.lon, distance: 2.2 }))}>
          Show the path
        </button>
        {upcoming && (
          <button type="button" className="btn btn-sm" aria-pressed={on} onClick={() => void toggle()} title={`Notify 5 minutes before ${timeFmt.format(startV)} (keep this tab open)`}>
            {on ? <BellRing size={12} /> : <Bell size={12} />} {on ? "Reminder set" : "Remind me"}
          </button>
        )}
      </div>
      {on && <Note className="mt-1.5">You&apos;ll get a notification 5 minutes before, as long as this tab stays open.</Note>}
    </div>
  );
}

export function PassesPage() {
  const cat = useCatalog();
  const observer = useStore((s) => s.observer);
  const selected = useStore((s) => s.selected);
  const sim = useStore((s) => s.sim);
  const [sat, setSat] = useState(ISS_ID);
  const [passes, setPasses] = useState<Pass[] | null>(null);
  const [pick, setPick] = useState(0);
  const [filter, setFilter] = useState<"all" | "visible">("all");
  const [busy, setBusy] = useState(false);
  const reqRef = useRef(0);
  useRouteMode("explore");

  // ?sat= picks the object (ShareSync selects it too); otherwise the ISS.
  useEffect(() => {
    const id = Number(new URLSearchParams(window.location.search).get("sat"));
    if (id) setSat(id);
    useStore.setState({ introDone: true, layers: { ...useStore.getState().layers, groundTrack: true } });
    return () => useStore.setState({ earthLock: false, pass: null });
  }, []);
  // Follow the globe's selection, so clicking an object there predicts its passes.
  useEffect(() => {
    if (selected !== null) setSat(selected);
  }, [selected]);

  // Recompute when the object, location or (after a jump) the time changes.
  const startBucket = Math.floor(simNow(sim) / 600_000);
  useEffect(() => {
    if (!cat || !observer || !engine.ready) return;
    const i = cat.indexOf(sat);
    if (i < 0) return;
    const req = ++reqRef.current;
    setBusy(true);
    const start = simNow() - 15 * 60_000;
    void engine.passes(i, { lat: observer.lat, lon: observer.lon, elevation: observer.elevation }, start, cat.period[i] > 600 ? 3 : 10, 40).then((p) => {
      if (req !== reqRef.current) return;
      setBusy(false);
      setPasses(p);
      setPick(0);
    });
  }, [cat, observer, sat, startBucket]);

  // The worker may not be ready on first visit; poll briefly.
  const [, force] = useState(0);
  useEffect(() => {
    if (engine.ready) return;
    const id = setInterval(() => engine.ready && force((n) => n + 1), 300);
    return () => clearInterval(id);
  }, []);

  const name = cat && cat.indexOf(sat) >= 0 ? cat.cols.name[cat.indexOf(sat)] : "…";
  const shown = (passes ?? []).filter((p) => (filter === "visible" ? p.kind === "visible" : true)).slice(0, 12);
  const current = shown[pick] ?? null;
  useEffect(() => {
    useStore.setState({ pass: current });
  }, [current]);
  const nVisible = (passes ?? []).filter((p) => p.kind === "visible").length;

  return (
    <Dock title="Passes over you" lead="When a satellite crosses your sky, and whether you could see it with your own eyes." wide>
      <Block title="Where are you?">
        <LocationPicker observer={observer} />
      </Block>
      <Block title="Which object?">
        <div className="mb-2 flex flex-wrap gap-1">
          {QUICK.map((q) => (
            <button key={q.id} type="button" className="btn btn-sm" aria-pressed={sat === q.id} onClick={() => (setSat(q.id), select(q.id))}>
              {q.label}
            </button>
          ))}
          {!QUICK.some((q) => q.id === sat) && (
            <span className="btn btn-sm" aria-pressed="true">
              {name}
            </span>
          )}
        </div>
        <SearchBox placeholder="Any other object: name or NORAD id" onPick={(id) => (setSat(id), select(id))} />
      </Block>
      {observer ? (
        <>
          <Block
            title={`Next passes of ${name}`}
            aside={
              <Segmented
                label="Which passes"
                value={filter}
                onChange={(k) => (setFilter(k), setPick(0))}
                options={[
                  { k: "all", label: "All" },
                  { k: "visible", label: `Visible (${nVisible})` },
                ]}
              />
            }
          >
            {busy && !passes && <p className="blink text-[12.5px] text-silver">Predicting…</p>}
            {!engine.ready && <p className="blink text-[12.5px] text-silver">Starting the orbit engine…</p>}
            {passes && shown.length === 0 && (
              <p className="text-[12.5px] leading-relaxed text-silver">
                {filter === "visible" ? "No naked-eye passes in the next 10 days. Satellites are visible only around dusk and dawn, when you are in darkness and they are still in sunlight. Try All to see every pass." : `${name} never rises above your horizon from here in this window. Its orbit may not reach your latitude.`}
              </p>
            )}
            <div className="-mx-2">
              {shown.map((p, k) => (
                <PassRow key={p.rise} pass={p} active={k === pick} onPick={() => (setPick(k), sound.tick())} />
              ))}
            </div>
            <Note className="mt-2">
              Times in your device&apos;s time zone ({tzLabel()}). Predicted from public elements with SGP4; expect them to be right within a minute for the next few days, less so further out.
            </Note>
          </Block>
          {current && (
            <Block title="This pass">
              <PassDetail pass={current} name={name} observer={observer} />
            </Block>
          )}
          <Block title="Geometric or visible?">
            <Note>
              Any time a satellite is above your horizon is a <span className="text-silver">geometric pass</span>. You can only see it when it is sunlit, your sky is dark (Sun at least 6° below the horizon) and it is at least 10° up. Even then, weather, city lights and the satellite&apos;s size and attitude decide how bright it looks. Orbital doesn&apos;t predict brightness.
            </Note>
          </Block>
        </>
      ) : (
        <Block>
          <p className="text-[12.5px] leading-relaxed text-silver">Choose a city or share your location to see when {name} passes over you.</p>
        </Block>
      )}
    </Dock>
  );
}
