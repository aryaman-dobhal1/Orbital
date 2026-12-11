"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { CalendarClock, ChevronsLeft, ChevronsRight, Pause, Play, Radio, Rewind, SkipForward } from "lucide-react";
import { clock, isLive, simNow, SPEEDS, useStore } from "@/state/store";
import { useCatalog, useSelectedState, useSimTime } from "@/lib/hooks/use-orbital";
import { fmtCountdown, fmtDuration, fmtUtc } from "@/lib/format";
import { sound } from "@/lib/sound";
import { cn } from "@/lib/cn";
import { elementAgeDays, freshness, nextAscendingNode } from "@/lib/orbit/sgp4";

const RANGE_DAYS = 7;

/** Tick marks for the ±7-day scrubber, one per day, labels every other day. */
function Scrubber({ t }: { t: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const now = useMemo(() => Date.now(), []);
  const start = now - RANGE_DAYS * 86400_000;
  const span = 2 * RANGE_DAYS * 86400_000;
  const frac = Math.min(1, Math.max(0, (t - start) / span));
  const nowFrac = 0.5;
  const drag = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    const k = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    clock.jump(start + k * span);
  };
  const days = [];
  for (let d = -RANGE_DAYS; d <= RANGE_DAYS; d++) days.push(d);
  return (
    <div
      ref={ref}
      className="group relative mt-1 h-8 cursor-ew-resize touch-none select-none"
      role="slider"
      aria-label="Simulated time, seven days either side of now"
      aria-valuemin={start}
      aria-valuemax={start + span}
      aria-valuenow={Math.round(t)}
      aria-valuetext={fmtUtc(t) + " UTC"}
      tabIndex={0}
      onPointerDown={(e) => {
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        drag(e.clientX);
        sound.tick();
      }}
      onPointerMove={(e) => e.buttons && drag(e.clientX)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 3600_000 : 60_000;
        if (e.key === "ArrowLeft") clock.shift(-step);
        if (e.key === "ArrowRight") clock.shift(step);
      }}
    >
      {/* Track. Elements are most accurate near their epochs, so the line fades towards the far past and future. */}
      <div className="absolute inset-x-0 bottom-2.5 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
      {days.map((d) => (
        <div key={d} className={cn("absolute bottom-1.5 w-px", d === 0 ? "h-3 bg-white/40" : "h-1.5 bg-white/15")} style={{ left: `${((d + RANGE_DAYS) / (2 * RANGE_DAYS)) * 100}%` }}>
          {(d === 0 || Math.abs(d) % 2 === 1) && (
            <span className={cn("num absolute bottom-3.5 -translate-x-1/2 whitespace-nowrap text-[11px] text-dim", (Math.abs(d) === 1 || Math.abs(d) === 5) && "hidden sm:inline")}>{d === 0 ? "Today" : d > 0 ? `+${d} d` : `−${-d} d`}</span>
          )}
        </div>
      ))}
      <div className="absolute bottom-1 h-3 -translate-x-1/2" style={{ left: `${nowFrac * 100}%` }} />
      <div className="absolute bottom-[5px] -ml-[6px] h-3 w-3 rounded-full bg-white shadow-[0_0_0_4px_rgb(3_5_10/0.8)] transition-transform group-active:scale-125" style={{ left: `${frac * 100}%` }} />
    </div>
  );
}

export function TimeBar() {
  const t = useSimTime(8);
  const sim = useStore((s) => s.sim);
  const selected = useStore((s) => s.selected);
  const cat = useCatalog();
  const sel = useSelectedState(2);
  const path = usePathname();
  const [dateOpen, setDateOpen] = useState(false);
  const live = isLive(sim);
  const offset = t - Date.now();

  // Keyboard shortcuts for the time machine.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target as HTMLElement).isContentEditable) return;
      if (e.key === " ") {
        e.preventDefault();
        clock.toggle();
      } else if (e.key.toLowerCase() === "l") clock.live();
      else if (e.key === "]" || e.key === "[") {
        const r = Math.abs(useStore.getState().sim.rate);
        const k = SPEEDS.findIndex((s) => s >= r);
        const next = e.key === "]" ? SPEEDS[Math.min(SPEEDS.length - 1, k + 1)] : SPEEDS[Math.max(0, k - 1)];
        clock.setRate(Math.sign(useStore.getState().sim.rate || 1) * next);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Publish the bar's height as --tb so panels above it can sit clear of it at any width.
  const measure = useCallback((el: HTMLDivElement | null) => {
    const root = document.documentElement.style;
    if (!el) return;
    const ro = new ResizeObserver(() => root.setProperty("--tb", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.removeProperty("--tb");
    };
  }, []);

  const i = cat && selected !== null ? cat.indexOf(selected) : -1;
  const period = i >= 0 ? cat!.period[i] : null;
  const age = i >= 0 ? elementAgeDays(cat!.cols.epoch[i], t) : cat ? elementAgeDays(cat.medianEpoch(), t) : 0;
  const fr = freshness(age);
  const compact = path.startsWith("/stories");
  // Revolutions are counted from the ascending node (northbound equator crossing).
  let nextRev: number | null = null;
  if (period && sel && i >= 0 && period < 1000) {
    const rec = cat!.satrec(i);
    const node = rec ? nextAscendingNode(rec, t, period) : null;
    if (node) nextRev = node - t;
  }

  return (
    <div ref={measure} data-occlude="bottom" className={cn("pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-2 pb-2 sm:px-4 sm:pb-3", compact && "opacity-90")}>
      <div className="panel pointer-events-auto w-full max-w-[920px] px-4 pb-1.5 pt-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {/* Clock readout */}
          <div className="min-w-[14rem]">
            <div className="num text-[19px] font-[350] leading-tight tracking-[-0.01em] text-white">
              {fmtUtc(t)} <span className="text-[12px] text-dim">UTC</span>
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[12px]">
              {live ? (
                <>
                  <span className="live-beacon" />
                  <span className="text-silver">Live</span>
                </>
              ) : !sim.playing ? (
                <span className="text-silver">Paused, simulated time</span>
              ) : (
                <span className="text-amber">
                  Simulated, {sim.rate < 0 ? "running backwards at " : ""}
                  {Math.abs(sim.rate).toLocaleString()}× speed
                </span>
              )}
              {!live && <span className="num text-dim">{Math.abs(offset) < 5000 ? "" : `${offset > 0 ? "+" : "−"}${fmtDuration(Math.abs(offset) / 1000)}`}</span>}
            </div>
          </div>

          {/* Transport */}
          <div className="flex items-center gap-1">
            <button type="button" className="btn btn-sm" aria-pressed={sim.rate < 0} aria-label="Reverse time" title="Reverse" onClick={() => clock.reverse()}>
              <Rewind size={13} />
            </button>
            <button type="button" className="btn btn-sm" aria-label="Back one hour" title="−1 h (Shift+←)" onClick={() => clock.shift(-3600_000)}>
              <ChevronsLeft size={13} />
            </button>
            <button type="button" className="btn btn-solid !h-9 !w-9 !rounded-full !p-0" aria-label={sim.playing ? "Pause" : "Play"} title="Play/pause (Space)" onClick={() => (clock.toggle(), sound.tick())}>
              {sim.playing ? <Pause size={14} /> : <Play size={14} />}
            </button>
            <button type="button" className="btn btn-sm" aria-label="Forward one hour" title="+1 h (Shift+→)" onClick={() => clock.shift(3600_000)}>
              <ChevronsRight size={13} />
            </button>
            {period && (
              <button type="button" className="btn btn-sm" title="Jump forward one orbital period of the selected object" onClick={() => clock.shift(period * 60_000)}>
                <SkipForward size={13} /> 1 orbit
              </button>
            )}
            <button type="button" className={cn("btn btn-sm", live && "btn-primary")} title="Back to the present at real speed (L)" onClick={() => (clock.live(), sound.chirp())}>
              <Radio size={13} /> Now
            </button>
            <div className="relative">
              <button type="button" className="btn btn-sm" aria-label="Jump to a date" aria-expanded={dateOpen} onClick={() => setDateOpen((v) => !v)}>
                <CalendarClock size={13} />
              </button>
              {dateOpen && <DateJump onClose={() => setDateOpen(false)} />}
            </div>
          </div>

          {/* Speed */}
          <div className="flex items-center rounded-full bg-white/[0.04] p-0.5" role="group" aria-label="Simulation speed">
            {SPEEDS.map((s) => (
              <button key={s} type="button" className={cn("num rounded-full px-2 py-1 text-[11.5px] transition-colors", Math.abs(sim.rate) === s ? "bg-white/12 text-white" : "text-dim hover:text-white")} aria-pressed={Math.abs(sim.rate) === s} onClick={() => (clock.setRate(Math.sign(sim.rate || 1) * s), sound.tick())}>
                {s.toLocaleString()}×
              </button>
            ))}
          </div>

          {/* Context */}
          <div className="ml-auto hidden flex-col items-end text-right md:flex">
            {period ? (
              <>
                <span className="num text-[12px] text-silver">
                  {nextRev !== null ? <>Next orbit begins in <span className="text-white">{fmtCountdown(nextRev)}</span></> : `One orbit takes ${period.toFixed(1)} min`}
                </span>
              </>
            ) : (
              <span className="text-[12px] text-dim">
                <Kbd>Space</Kbd> pause <Kbd>[</Kbd>
                <Kbd>]</Kbd> speed <Kbd>L</Kbd> live
              </span>
            )}
            <span className={cn("num mt-0.5 text-[11.5px]", fr.level === "fresh" ? "text-dim" : fr.level === "aging" ? "text-silver" : fr.level === "stale" ? "text-amber" : "text-red")} title="SGP4 accuracy falls as the time drifts from the element epoch">
              {i >= 0 ? "Elements" : "Typical elements"} {age >= 0 ? `${age.toFixed(1)} days old here` : `${(-age).toFixed(1)} days ahead of this moment`}
              {fr.level !== "fresh" && `, ${fr.label.toLowerCase()}`}
            </span>
          </div>
        </div>
        <Scrubber t={t} />
      </div>
    </div>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="mx-0.5 rounded border border-line-strong px-1 text-[10.5px] text-silver">{children}</kbd>;
}

function DateJump({ onClose }: { onClose: () => void }) {
  const [v, setV] = useState(() => new Date(simNow()).toISOString().slice(0, 16));
  return (
    <form
      className="panel popover rise absolute bottom-10 left-0 z-50 w-64 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const ms = Date.parse(v + ":00Z");
        if (Number.isFinite(ms)) clock.jump(ms);
        onClose();
      }}
    >
      <label className="block text-[12.5px] text-silver">Jump to a moment (UTC)</label>
      <input type="datetime-local" className="field num mt-1.5" value={v} onChange={(e) => setV(e.target.value)} />
      <p className="mt-2 text-[11px] leading-snug text-dim">Positions come from current elements. Far from their epoch (more than a few days) they are increasingly approximate; years away they are meaningless.</p>
      <div className="mt-2 flex gap-2">
        <button type="submit" className="btn btn-sm btn-solid">
          Jump
        </button>
        <button type="button" className="btn btn-sm" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}
