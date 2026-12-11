"use client";

import { useMemo, useState } from "react";
import { Check, X } from "lucide-react";
import { useCatalog } from "@/lib/hooks/use-orbital";
import { fly, select, simNow, useStore } from "@/state/store";
import { REGIMES, type Catalog } from "@/lib/catalog/catalog";
import { RE } from "@/lib/orbit/elements";
import { stateAt } from "@/lib/orbit/sgp4";
import { inShadow, sunTemeKm } from "@/lib/orbit/frames";
import { fmtNum } from "@/lib/format";
import { cn } from "@/lib/cn";
import { sound } from "@/lib/sound";
import { useRouteMode } from "@/components/shell/use-route-mode";
import { REGIME_LABEL, useCodes } from "@/components/panels/object-panel";
import type { Codes } from "@/lib/catalog/stats";
import { Block, Dock, Note } from "./dock";

/**
 * A short quiz. Every question and answer is computed from the catalogue at the moment it is
 * asked, so the quiz can't state anything the data doesn't show.
 */

type Question = {
  key: string;
  prompt: string;
  options: string[];
  answer: number;
  /** Shown after answering: the numbers behind the answer. */
  explain: string;
  /** What "Show on globe" does after answering. */
  show?: () => void;
};

const ROUND = 6;

function shuffle<T>(xs: T[], rnd: () => number) {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function mulberry(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Options shuffled, with the index of the right one. */
function choice(right: string, wrong: string[], rnd: () => number) {
  const options = shuffle([right, ...wrong], rnd);
  return { options, answer: options.indexOf(right) };
}

/** Well-known objects, found by NORAD id or by name so nothing is hard-coded that might be missing. */
function notable(cat: Catalog) {
  const byId = (id: number) => (cat.indexOf(id) >= 0 ? cat.indexOf(id) : -1);
  const byName = (prefix: string) => {
    for (let i = 0; i < cat.n; i++) if (cat.cols.name[i].startsWith(prefix)) return i;
    return -1;
  };
  const list = [
    { label: "the ISS", i: byId(25544) },
    { label: "Hubble", i: byId(20580) },
    { label: "Tiangong", i: byId(48274) },
    { label: "Vanguard 1", i: byId(5) },
    { label: "a GPS satellite", i: byName("NAVSTAR") },
    { label: "a Starlink satellite", i: byName("STARLINK") },
    { label: "a GOES weather satellite", i: byName("GOES") },
  ];
  return list.filter((o) => o.i >= 0);
}

const showObject = (cat: Catalog, i: number) => () => select(cat.cols.id[i], { fly: true });
const altKm = (cat: Catalog, i: number) => cat.a[i] - RE;
const fmtPeriod = (min: number) => (min < 180 ? `${fmtNum(min, 0)} min` : `${fmtNum(min / 60, 1)} h`);

function makeQuestions(cat: Catalog, codes: Codes, seed: number): Question[] {
  const rnd = mulberry(seed);
  const objs = notable(cat);
  const out: Question[] = [];

  // Which flies higher?
  if (objs.length >= 2) {
    const [a, b] = shuffle(objs, rnd);
    const hi = altKm(cat, a.i) > altKm(cat, b.i) ? a : b;
    out.push({
      key: "higher",
      prompt: `Which flies higher, on average?`,
      ...choice(hi.label, [hi === a ? b.label : a.label], rnd),
      explain: `${a.label[0].toUpperCase() + a.label.slice(1)}: about ${fmtNum(altKm(cat, a.i))} km. ${b.label[0].toUpperCase() + b.label.slice(1)}: about ${fmtNum(altKm(cat, b.i))} km. Average height above the equator's radius, from current elements.`,
      show: showObject(cat, hi.i),
    });
  }

  // Which goes round faster?
  if (objs.length >= 2) {
    const [a, b] = shuffle(objs, rnd);
    const fast = cat.period[a.i] < cat.period[b.i] ? a : b;
    out.push({
      key: "faster",
      prompt: "Which takes less time to go once around the Earth?",
      ...choice(fast.label, [fast === a ? b.label : a.label], rnd),
      explain: `One orbit takes ${fmtPeriod(cat.period[a.i])} for ${a.label} and ${fmtPeriod(cat.period[b.i])} for ${b.label}. Lower orbits are shorter and faster.`,
      show: showObject(cat, fast.i),
    });
  }

  // How much debris?
  {
    let deb = 0;
    for (let i = 0; i < cat.n; i++) if (cat.cols.type[i] === "DEB") deb++;
    const round = (x: number) => fmtNum(Math.round(x / 100) * 100);
    const right = round(deb);
    out.push({
      key: "debris",
      prompt: "Roughly how many cataloged pieces of debris are in orbit?",
      ...choice(right, [round(deb / 8), round(deb / 3), round(deb * 4)], rnd),
      explain: `${fmtNum(deb)} objects in Orbital's catalogue are typed as debris. Only pieces roughly 10 cm and larger in low orbit are tracked; smaller fragments go uncounted.`,
      show: () => {
        const ids: number[] = [];
        for (let i = 0; i < cat.n; i++) if (cat.cols.type[i] === "DEB") ids.push(cat.cols.id[i]);
        useStore.setState({ highlight: { label: "Debris", ids, dimOthers: true } });
        fly({ kind: "home", distance: 4.2 }, 1.4);
      },
    });
  }

  // Busiest regime
  {
    const counts = REGIMES.map(() => 0);
    for (let i = 0; i < cat.n; i++) counts[cat.regime[i]]++;
    const order = REGIMES.map((r, k) => ({ r, n: counts[k] })).filter((x) => x.r !== "BEYOND");
    const top = order.reduce((m, x) => (x.n > m.n ? x : m));
    out.push({
      key: "regime",
      prompt: "Which kind of orbit holds the most cataloged objects?",
      ...choice(
        REGIME_LABEL[top.r],
        order.filter((x) => x !== top).map((x) => REGIME_LABEL[x.r]),
        rnd,
      ),
      explain: order.map((x) => `${REGIME_LABEL[x.r]}: ${fmtNum(x.n)}`).join(". ") + ".",
    });
  }

  // Biggest owner
  {
    const by = new Map<string, number>();
    for (let i = 0; i < cat.n; i++) by.set(cat.cols.owner[i], (by.get(cat.cols.owner[i]) ?? 0) + 1);
    const top = [...by.entries()].filter(([k]) => k && codes.owners[k]).sort((x, y) => y[1] - x[1]).slice(0, 4);
    if (top.length === 4) {
      const name = (k: string) => codes.owners[k];
      out.push({
        key: "owner",
        prompt: "Which owner has the most objects in orbit, counting debris and spent stages?",
        ...choice(name(top[0][0]), top.slice(1).map(([k]) => name(k)), rnd),
        explain: top.map(([k, n]) => `${name(k)}: ${fmtNum(n)}`).join(". ") + ". Owners as recorded in the SATCAT.",
        show: () => {
          const ids: number[] = [];
          for (let i = 0; i < cat.n; i++) if (cat.cols.owner[i] === top[0][0]) ids.push(cat.cols.id[i]);
          useStore.setState({ highlight: { label: name(top[0][0]), ids, dimOthers: true } });
        },
      });
    }
  }

  // Oldest still up
  {
    const pay: number[] = [];
    for (let i = 0; i < cat.n; i++) if (cat.cols.type[i] === "PAY" && cat.launchYear[i] > 0) pay.push(i);
    pay.sort((x, y) => cat.cols.launch[x].localeCompare(cat.cols.launch[y]));
    if (pay.length > 100) {
      const first = pay[0];
      // One from each later decade, so the answer takes some thought but isn't a coin toss.
      const pick = (from: number, to: number) => {
        const c = pay.filter((i) => cat.launchYear[i] >= from && cat.launchYear[i] < to);
        return c.length ? c[Math.floor(rnd() * c.length)] : -1;
      };
      const others = [pick(1960, 1970), pick(1970, 1985), pick(1985, 2000)].filter((i) => i >= 0 && i !== first);
      const label = (i: number) => cat.cols.name[i];
      out.push({
        key: "oldest",
        prompt: "Which of these satellites was launched first? All are still in orbit.",
        ...choice(label(first), others.map(label), rnd),
        explain: [first, ...others].map((i) => `${label(i)}: ${cat.cols.launch[i]}`).join(". ") + ".",
        show: showObject(cat, first),
      });
    }
  }

  // Sunlit right now
  {
    const i = cat.indexOf(25544);
    const rec = i >= 0 ? cat.satrec(i) : null;
    if (rec) {
      out.push({
        key: "sunlit",
        prompt: "At the time on the clock below, is the ISS in sunlight or in Earth's shadow?",
        options: ["In sunlight", "In Earth's shadow"],
        // Decided when answered; see `answerOf`.
        answer: -1,
        explain: "Worked out with SGP4 for the ISS and a solar position for that moment. The station spends roughly a third of each orbit in shadow.",
        show: showObject(cat, i),
      });
    }
  }

  // Starlink share
  {
    let sl = 0;
    for (let i = 0; i < cat.n; i++) if (cat.cols.name[i].startsWith("STARLINK")) sl++;
    if (sl > 0) {
      const pct = (sl / cat.n) * 100;
      const f = (x: number) => `About ${fmtNum(Math.round(x / 5) * 5)}%`;
      const right = f(pct);
      const wrong = [pct / 4, pct / 2, Math.min(95, pct * 1.8)].map(f).filter((w) => w !== right);
      out.push({
        key: "starlink",
        prompt: "What share of all cataloged objects in orbit are Starlink satellites?",
        ...choice(right, [...new Set(wrong)], rnd),
        explain: `${fmtNum(sl)} of ${fmtNum(cat.n)} objects, ${fmtNum(pct, 1)}%.`,
        show: () => {
          const ids: number[] = [];
          for (let i = 0; i < cat.n; i++) if (cat.cols.name[i].startsWith("STARLINK")) ids.push(cat.cols.id[i]);
          useStore.setState({ highlight: { label: "Starlink", ids, dimOthers: true } });
          fly({ kind: "home", distance: 4.2 }, 1.4);
        },
      });
    }
  }

  return shuffle(out, rnd).slice(0, ROUND);
}

/** The right option, deciding time-dependent questions at the moment of answering. */
function answerOf(q: Question, cat: Catalog) {
  if (q.key !== "sunlit") return { answer: q.answer, explain: q.explain };
  const t = simNow();
  const rec = cat.satrec(cat.indexOf(25544));
  const s = rec ? stateAt(rec, t) : null;
  if (!s) return { answer: -1, explain: "SGP4 couldn't place the ISS at this time." };
  const dark = inShadow(s.r, sunTemeKm(t));
  return { answer: dark ? 1 : 0, explain: `${dark ? "In shadow" : "In sunlight"} at ${new Date(t).toISOString().slice(11, 16)} UTC. ${q.explain}` };
}

export function ChallengePage() {
  useRouteMode("explore");
  const cat = useCatalog();
  const codes = useCodes();
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9));
  // Wait for both, so a round isn't reshuffled when the owner names arrive mid-quiz.
  const questions = useMemo(() => (cat && codes ? makeQuestions(cat, codes, seed) : []), [cat, codes, seed]);
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<{ choice: number; answer: number; explain: string }[]>([]);

  const q = questions[step];
  const done = questions.length > 0 && step >= questions.length;
  const score = picked.filter((p) => p.choice === p.answer).length;
  const current = picked[step];

  const pick = (k: number) => {
    if (!cat || !q || current) return;
    const r = answerOf(q, cat);
    setPicked((p) => [...p, { choice: k, ...r }]);
    if (k === r.answer) sound.tick();
  };
  const next = () => {
    useStore.setState({ highlight: null });
    setStep((s) => s + 1);
  };
  const again = () => {
    useStore.setState({ highlight: null });
    setSeed(Math.floor(Math.random() * 1e9));
    setStep(0);
    setPicked([]);
  };

  return (
    <Dock title="Orbit challenge" lead="Six questions about what is in orbit right now. The answers come from the live catalogue, so they change as the sky does." wide>
      {!(cat && codes) && <Block><p className="blink text-[12.5px] text-silver">Loading the catalogue…</p></Block>}
      {q && (
        <Block title={`Question ${step + 1} of ${questions.length}`} aside={<span className="num text-[12px] text-dim">{score} right so far</span>}>
          <p className="text-[15px] leading-snug text-white">{q.prompt}</p>
          <div className="mt-3 grid gap-1.5">
            {q.options.map((o, k) => {
              const right = current && k === current.answer;
              const wrong = current && k === current.choice && k !== current.answer;
              return (
                <button
                  key={o}
                  type="button"
                  disabled={!!current}
                  onClick={() => pick(k)}
                  className={cn("btn justify-between text-left", right && "!border-white/50 !text-white", wrong && "!text-dim line-through")}
                >
                  <span>{o}</span>
                  {right && <Check size={14} aria-label="Right answer" />}
                  {wrong && <X size={14} aria-label="Your answer" />}
                </button>
              );
            })}
          </div>
          {current && (
            <div className="mt-3">
              <p className="text-[13px] text-white">{current.choice === current.answer ? "Right." : "Not quite."}</p>
              <Note className="mt-1">{current.explain}</Note>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {q.show && (
                  <button type="button" className="btn btn-sm" onClick={q.show}>
                    Show on globe
                  </button>
                )}
                <button type="button" className="btn btn-sm" onClick={next}>
                  {step + 1 < questions.length ? "Next question" : "See your score"}
                </button>
              </div>
            </div>
          )}
        </Block>
      )}
      {done && (
        <Block title="Done">
          <p className="display num text-[34px] font-[250] leading-none text-white">
            {score} <span className="text-[16px] text-silver">of {questions.length}</span>
          </p>
          <ul className="mt-3 space-y-1 text-[12.5px]">
            {questions.map((qq, k) => (
              <li key={qq.key} className="flex gap-2">
                <span className={picked[k]?.choice === picked[k]?.answer ? "text-white" : "text-dim"}>{picked[k]?.choice === picked[k]?.answer ? <Check size={13} /> : <X size={13} />}</span>
                <span className="text-silver">{qq.prompt}</span>
              </li>
            ))}
          </ul>
          <button type="button" className="btn btn-sm mt-3" onClick={again}>
            Play a new round
          </button>
        </Block>
      )}
      <Block>
        <Note>Each round picks six of eight question types and different objects. Altitudes and periods come from each object&apos;s current public elements.</Note>
      </Block>
    </Dock>
  );
}
