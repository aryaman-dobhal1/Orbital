"use client";

export type TypeCounts = { PAY: number; "R/B": number; DEB: number; UNK: number };
export type Stats = {
  generatedAt: string;
  satcatFetchedAt?: string;
  totals: { everCataloged: number; onOrbit: number; onOrbitByType: Record<string, number>; decayed: number; activeCelestrak: number; launches: number };
  population: ({ year: number } & TypeCounts)[];
  launchesByYear: { year: number; launches: number; payloads: number }[];
  decaysByYear: { year: number; n: number }[];
  altitude: ({ lo: number; hi: number } & TypeCounts)[];
  inclination: ({ lo: number; hi: number } & TypeCounts)[];
  regimes: Record<string, TypeCounts>;
  owners: { owner: string; total: number; PAY: number; active: number; DEB: number; "R/B": number }[];
};

export type Launch = { id: string; date: string; site: string; owner: string; objects: number; payloads: string[]; onOrbit: number; types: Record<string, number> };
export type Codes = { sites: Record<string, string>; owners: Record<string, string> };
export type City = [name: string, country: string, lat: number, lon: number, elevation: number, population: number];

const memo = new Map<string, Promise<unknown>>();
function load<T>(url: string): Promise<T> {
  if (!memo.has(url)) {
    const p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
      return r.json();
    });
    p.catch(() => memo.delete(url));
    memo.set(url, p);
  }
  return memo.get(url) as Promise<T>;
}

export const loadStats = () => load<Stats>("/data/stats.json");
export const loadLaunches = () => load<{ generatedAt: string; launches: Launch[] }>("/data/launches.json");
export const loadCodes = () => load<Codes>("/data/codes.json");
export const loadCities = () => load<{ source: string; rows: City[] }>("/data/cities.json");

export const TYPE_LABEL: Record<string, string> = { PAY: "Payloads", "R/B": "Rocket bodies", DEB: "Debris", UNK: "Unknown" };
export const TYPE_COLOR: Record<string, string> = { PAY: "#38BDF8", "R/B": "#FFB547", DEB: "#FF4057", UNK: "#94A3B8" };
