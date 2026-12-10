// CelesTrak SOCRATES: Satellite Orbital Conjunction Reports Assessing Threatening Encounters in Space.
// A TLE-based screening that CelesTrak runs on the public catalogue. Useful to explore close approaches;
// NOT an operational conjunction assessment (those use owner/operator ephemerides and covariance).
import { parseCsv } from "./csv.ts";

export const SOCRATES_URL = "https://celestrak.org/SOCRATES/";
export const SOCRATES_CSV = "https://celestrak.org/SOCRATES/sort-minRange.csv";

export type Encounter = {
  a: number;
  aName: string;
  /** Days since epoch of object A's elements at TCA. */
  aDse: number;
  b: number;
  bName: string;
  bDse: number;
  /** Time of closest approach, ms UTC. */
  tca: number;
  /** Minimum range, km. */
  range: number;
  /** Relative speed at TCA, km/s. */
  speed: number;
  /** SOCRATES maximum probability (assumes the covariance that maximises it). */
  maxProb: number;
  /** Covariance dilution threshold, km. */
  dilution: number;
};

export type ConjunctionsFile = { fetchedAt?: string; url: string; rows: Encounter[]; live?: boolean };

export function parseSocrates(csv: string, now: number, limit: number): Encounter[] {
  const out: Encounter[] = [];
  for (const r of parseCsv(csv)) {
    const tca = Date.parse(r.TCA.replace(" ", "T") + "Z");
    const speed = Number(r.TCA_RELATIVE_SPEED);
    // Docked or co-located pairs (zero relative speed) are not encounters.
    if (!(speed > 0.01) || !(tca > now)) continue;
    out.push({ a: Number(r.NORAD_CAT_ID_1), aName: r.OBJECT_NAME_1, aDse: Number(r.DSE_1), b: Number(r.NORAD_CAT_ID_2), bName: r.OBJECT_NAME_2, bDse: Number(r.DSE_2), tca, range: Number(r.TCA_RANGE), speed, maxProb: Number(r.MAX_PROB), dilution: Number(r.DILUTION) });
    if (out.length >= limit) break;
  }
  return out;
}

/** Reads only the head of the (sorted, ~20 MB) report. */
export async function fetchSocratesHead(maxBytes = 2_500_000, init?: RequestInit) {
  const res = await fetch(SOCRATES_CSV, init);
  if (!res.ok || !res.body) throw new Error(`SOCRATES: HTTP ${res.status}`);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let n = 0;
  while (n < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    n += value.length;
  }
  await reader.cancel().catch(() => {});
  const buf = new Uint8Array(n);
  let o = 0;
  for (const c of chunks) {
    buf.set(c, o);
    o += c.length;
  }
  const text = new TextDecoder().decode(buf);
  return text.slice(0, text.lastIndexOf("\n") + 1);
}
