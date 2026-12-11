// Builds ORBITAL's data snapshot from public sources.
//
//   public/data/catalog.json       elements + SATCAT metadata + categories for every object we can place
//   public/data/stats.json         SATCAT aggregates: population history, launches, altitude, inclination, owners
//   public/data/launches.json      every launch in SATCAT (grouped by international designator)
//   public/data/conjunctions.json  closest upcoming approaches from CelesTrak SOCRATES
//   public/data/cities.json        GeoNames cities (population ≥ 100k) for the pass predictor
//   public/data/codes.json         SATCAT owner and launch-site code descriptions
//
// Raw downloads are cached in data/raw for two hours: CelesTrak asks clients not to fetch the same
// data more often than that. Run: npm run data
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { parseCsv } from "../../src/lib/catalog/csv.ts";
import { CATEGORIES, ELEMENT_QUERIES, GROUPS, classify, gpRow, gpUrl, CELESTRAK, type CatalogColumns, type CatalogFile, type GpRow, type Source } from "../../src/lib/catalog/schema.ts";
import { regimeOf } from "../../src/lib/orbit/elements.ts";
import { parseSocrates } from "../../src/lib/catalog/socrates.ts";

const ROOT = join(import.meta.dirname, "../..");
const RAW = join(ROOT, "data/raw");
const OUT = join(ROOT, "public/data");
const UA = "ORBITAL-snapshot/0.1 (educational orbital visualisation)";
const MAX_AGE_MS = 2 * 3600 * 1000;

const sources: Source[] = [];

async function cached(file: string, url: string, opts: { maxBytes?: number; note?: string; name?: string } = {}) {
  const path = join(RAW, file);
  const meta = path + ".meta.json";
  if (existsSync(path) && existsSync(meta)) {
    const s = await stat(path);
    if (Date.now() - s.mtimeMs < MAX_AGE_MS) {
      const m = JSON.parse(await readFile(meta, "utf8"));
      if (opts.name) sources.push({ name: opts.name, url, fetchedAt: m.fetchedAt, note: opts.note });
      return readFile(path, "utf8");
    }
  }
  process.stdout.write(`  fetch ${url} … `);
  let res: Response | null = null;
  // CelesTrak answers 500 now and then under load; back off and retry a few times.
  for (let attempt = 0; attempt < 4; attempt++) {
    res = await fetch(url, { headers: { "User-Agent": UA } });
    // 403 is CelesTrak refusing a repeat download (the dev server's /api/elements may have just
    // fetched the same file); retrying won't help.
    if (res.ok || res.status === 403) break;
    process.stdout.write(`HTTP ${res.status}, retrying … `);
    await new Promise((r) => setTimeout(r, 4000 * (attempt + 1)));
  }
  if (!res || !res.ok || !res.body) {
    // Fall back to an older download rather than failing, and keep its real fetch time.
    if (existsSync(path) && existsSync(meta)) {
      const m = JSON.parse(await readFile(meta, "utf8"));
      console.log(`HTTP ${res?.status}; using the copy from ${m.fetchedAt}`);
      if (opts.name) sources.push({ name: opts.name, url, fetchedAt: m.fetchedAt, note: opts.note });
      return readFile(path, "utf8");
    }
    throw new Error(`${url}: HTTP ${res?.status}`);
  }
  let text: string;
  if (opts.maxBytes) {
    // Read only the head of very large files (SOCRATES is sorted, so the head is what we need).
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let n = 0;
    while (n < opts.maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      n += value.length;
    }
    await reader.cancel();
    text = Buffer.concat(chunks).toString("utf8");
    text = text.slice(0, text.lastIndexOf("\n") + 1);
  } else text = await res.text();
  if (/^Invalid query|^No GP data found/.test(text)) throw new Error(`${url}: ${text.slice(0, 80)}`);
  const fetchedAt = new Date().toISOString();
  await writeFile(path, text);
  await writeFile(meta, JSON.stringify({ url, fetchedAt }));
  console.log(`${(text.length / 1024).toFixed(0)} KB`);
  if (opts.name) sources.push({ name: opts.name, url, fetchedAt, note: opts.note });
  await new Promise((r) => setTimeout(r, 1500));
  return text;
}

function htmlTable(html: string): string[][] {
  const out: string[][] = [];
  for (const row of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cells = [...row[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) =>
      c[1]
        .replace(/<[^>]+>/g, "")
        .replace(/&amp;/g, "&")
        .replace(/&nbsp;/g, " ")
        .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
        .replace(/&(oslash|mdash|ndash|eacute|aacute|atilde|ccedil|uuml|ouml|auml);/g, (_, n: string) => ({ oslash: "ø", mdash: "—", ndash: "–", eacute: "é", aacute: "á", atilde: "ã", ccedil: "ç", uuml: "ü", ouml: "ö", auml: "ä" })[n] ?? "")
        .trim(),
    );
    if (cells.length >= 2) out.push(cells);
  }
  return out;
}

/** Retired spacecraft with stories worth telling (see src/lib/content/objects.ts). */
const NOTABLE_IDS = [5, 43435, 11, 20, 29, 694, 2253, 2717, 3597, 5398, 7530, 10061, 22076];

const round = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;

async function main() {
  await mkdir(RAW, { recursive: true });
  await mkdir(OUT, { recursive: true });

  console.log("Element sets");
  const elements = new Map<number, GpRow>();
  const activeIds = new Set<number>();
  for (const q of ELEMENT_QUERIES) {
    const text = await cached(`gp-${q.key}.csv`, gpUrl(q.query), { name: `CelesTrak GP: ${q.label}` });
    for (const r of parseCsv(text)) {
      const g = gpRow(r);
      if (!g) continue;
      if (q.key === "active") activeIds.add(g.id);
      const prev = elements.get(g.id);
      if (!prev || g.epoch > prev.epoch) elements.set(g.id, g);
    }
  }
  console.log(`  ${elements.size} objects from the named queries, ${activeIds.size} active`);

  // The named queries miss retired payloads outside GEO and pieces not named DEB or R/B
  // (FENGYUN 1A, for one). Querying by launch year covers everything CelesTrak publishes.
  console.log("Element sets by launch year");
  const lastYear = new Date().getUTCFullYear();
  for (let y = 1958; y <= lastYear; y++) {
    try {
      const url = gpUrl(`INTDES=${y}`);
      const text = await cached(`gp-year-${y}.csv`, url);
      for (const r of parseCsv(text)) {
        const g = gpRow(r);
        if (!g) continue;
        const prev = elements.get(g.id);
        if (!prev || g.epoch > prev.epoch) elements.set(g.id, g);
      }
    } catch (e) {
      console.warn(`  ${y}: ${(e as Error).message}`);
    }
  }
  sources.push({ name: "CelesTrak GP: every object by launch year", url: gpUrl(`INTDES=${lastYear}`).replace(String(lastYear), "<year>"), fetchedAt: new Date().toISOString(), note: `One query per launch year, 1958 to ${lastYear}.` });
  console.log(`  ${elements.size} objects with elements`);

  // Notable objects outside every group we query (retired payloads), fetched one by one.
  console.log("Notable objects");
  for (const id of NOTABLE_IDS) {
    if (elements.has(id)) continue;
    try {
      const text = await cached(`catnr-${id}.csv`, gpUrl(`CATNR=${id}`));
      for (const r of parseCsv(text)) {
        const g = gpRow(r);
        if (g) elements.set(g.id, g);
      }
    } catch (e) {
      console.warn(`  skipped ${id}: ${(e as Error).message}`);
    }
  }

  console.log("Thematic groups");
  const tags = new Map<number, number[]>();
  for (let gi = 0; gi < GROUPS.length; gi++) {
    const g = GROUPS[gi];
    let text: string;
    try {
      text = await cached(`group-${g.key}.csv`, gpUrl(`GROUP=${g.key}`));
    } catch (e) {
      // A missing tag group only loses that tag; the objects themselves come from the element sets.
      console.warn(`  skipped group ${g.key}: ${(e as Error).message}`);
      continue;
    }
    for (const r of parseCsv(text)) {
      const row = gpRow(r);
      if (!row) continue;
      if (!elements.has(row.id)) elements.set(row.id, row); // e.g. stations' docked modules
      const list = tags.get(row.id) ?? [];
      if (!list.includes(gi)) list.push(gi);
      tags.set(row.id, list);
    }
  }
  sources.push({ name: "CelesTrak thematic groups (used for categories)", url: `${CELESTRAK}/NORAD/elements/`, fetchedAt: new Date().toISOString() });

  console.log("SATCAT");
  const satcatText = await cached("satcat.csv", `${CELESTRAK}/pub/satcat.csv`, { name: "CelesTrak SATCAT", note: "Object type, owner, launch date and site, decay date, radar cross-section." });
  const satcat = parseCsv(satcatText);
  const sat = new Map(satcat.map((r) => [Number(r.NORAD_CAT_ID), r]));

  // ── catalog.json ────────────────────────────────────────────
  const cols: CatalogColumns = { id: [], name: [], cospar: [], epoch: [], mm: [], ecc: [], inc: [], raan: [], argp: [], ma: [], bstar: [], ndot: [], nddot: [], rev: [], type: [], cat: [], ops: [], owner: [], launch: [], site: [], rcs: [], groups: [] };
  const catCounts = new Array(CATEGORIES.length).fill(0);
  let skippedDecayed = 0;
  const sorted = [...elements.values()].sort((a, b) => a.id - b.id);
  for (const e of sorted) {
    const s = sat.get(e.id);
    // A few element sets outlive their object; SATCAT's decay date is authoritative.
    if (s?.DECAY_DATE) {
      skippedDecayed++;
      continue;
    }
    const type = s?.OBJECT_TYPE || (/\bDEB\b/.test(e.name) ? "DEB" : /R\/B/.test(e.name) ? "R/B" : "PAY");
    const groups = tags.get(e.id) ?? [];
    const cat = CATEGORIES.findIndex((c) => c.id === classify({ id: e.id, name: e.name, type, active: activeIds.has(e.id), groups }));
    catCounts[cat]++;
    cols.id.push(e.id);
    cols.name.push(e.name);
    cols.cospar.push(e.cospar);
    cols.epoch.push(e.epoch);
    cols.mm.push(e.mm);
    cols.ecc.push(e.ecc);
    cols.inc.push(e.inc);
    cols.raan.push(e.raan);
    cols.argp.push(e.argp);
    cols.ma.push(e.ma);
    cols.bstar.push(e.bstar);
    cols.ndot.push(e.ndot);
    cols.nddot.push(e.nddot);
    cols.rev.push(e.rev);
    cols.type.push(type);
    cols.cat.push(cat);
    cols.ops.push(s?.OPS_STATUS_CODE ?? "");
    cols.owner.push(s?.OWNER ?? "");
    cols.launch.push(s?.LAUNCH_DATE ?? "");
    cols.site.push(s?.LAUNCH_SITE ?? "");
    cols.rcs.push(s?.RCS ? round(Number(s.RCS), 4) : null);
    cols.groups.push(groups);
  }

  const onOrbitRows = satcat.filter((r) => !r.DECAY_DATE && r.ORBIT_CENTER === "EA");
  const byType: Record<string, number> = {};
  for (const r of onOrbitRows) byType[r.OBJECT_TYPE] = (byType[r.OBJECT_TYPE] ?? 0) + 1;
  const placed = new Set(cols.id);
  const noElements = onOrbitRows.filter((r) => r.DATA_STATUS_CODE === "NEA").length;
  const catalog: CatalogFile = {
    version: 1,
    generatedAt: new Date().toISOString(),
    sources,
    onOrbit: { total: onOrbitRows.length, byType, withElements: onOrbitRows.filter((r) => placed.has(Number(r.NORAD_CAT_ID))).length, noElementsAvailable: noElements },
    cols,
  };
  await writeFile(join(OUT, "catalog.json"), JSON.stringify(catalog));
  console.log(`catalog.json: ${cols.id.length} objects (${skippedDecayed} decayed skipped)`);
  CATEGORIES.forEach((c, i) => console.log(`  ${c.label.padEnd(28)} ${catCounts[i]}`));

  // ── stats.json ──────────────────────────────────────────────
  const thisYear = new Date().getUTCFullYear();
  const types = ["PAY", "R/B", "DEB", "UNK"] as const;
  const population: { year: number; PAY: number; "R/B": number; DEB: number; UNK: number }[] = [];
  const earth = satcat.filter((r) => r.ORBIT_CENTER === "EA" && r.LAUNCH_DATE);
  for (let y = 1957; y <= thisYear; y++) {
    const cut = y === thisYear ? new Date().toISOString().slice(0, 10) : `${y}-12-31`;
    const row = { year: y, PAY: 0, "R/B": 0, DEB: 0, UNK: 0 };
    for (const r of earth) {
      if (r.LAUNCH_DATE > cut) continue;
      if (r.DECAY_DATE && r.DECAY_DATE <= cut) continue;
      const t = (types as readonly string[]).includes(r.OBJECT_TYPE) ? (r.OBJECT_TYPE as (typeof types)[number]) : "UNK";
      row[t]++;
    }
    population.push(row);
  }

  const launchMap = new Map<string, { id: string; date: string; site: string; owner: string; objects: number; payloads: string[]; onOrbit: number; types: Record<string, number> }>();
  for (const r of satcat) {
    const m = r.OBJECT_ID.match(/^(\d{4}-\d{3})/);
    if (!m || !r.LAUNCH_DATE) continue;
    const L = launchMap.get(m[1]) ?? { id: m[1], date: r.LAUNCH_DATE, site: r.LAUNCH_SITE, owner: r.OWNER, objects: 0, payloads: [], onOrbit: 0, types: {} };
    L.objects++;
    L.types[r.OBJECT_TYPE] = (L.types[r.OBJECT_TYPE] ?? 0) + 1;
    if (r.OBJECT_TYPE === "PAY" && L.payloads.length < 4) L.payloads.push(r.OBJECT_NAME);
    if (r.OBJECT_TYPE === "PAY" && L.payloads.length === 1) L.owner = r.OWNER;
    if (!r.DECAY_DATE) L.onOrbit++;
    launchMap.set(m[1], L);
  }
  const launches = [...launchMap.values()].sort((a, b) => a.id.localeCompare(b.id));
  const launchesByYear = new Map<number, { year: number; launches: number; payloads: number }>();
  for (const L of launches) {
    const y = Number(L.date.slice(0, 4));
    const e = launchesByYear.get(y) ?? { year: y, launches: 0, payloads: 0 };
    e.launches++;
    e.payloads += L.types.PAY ?? 0;
    launchesByYear.set(y, e);
  }
  const decaysByYear = new Map<number, number>();
  for (const r of satcat) if (r.DECAY_DATE) decaysByYear.set(Number(r.DECAY_DATE.slice(0, 4)), (decaysByYear.get(Number(r.DECAY_DATE.slice(0, 4))) ?? 0) + 1);

  // Current on-orbit distributions, from SATCAT's (mean) apogee, perigee, period and inclination.
  const altBins: { lo: number; hi: number; PAY: number; "R/B": number; DEB: number; UNK: number }[] = [];
  for (let lo = 100; lo < 2000; lo += 50) altBins.push({ lo, hi: lo + 50, PAY: 0, "R/B": 0, DEB: 0, UNK: 0 });
  const incBins: { lo: number; hi: number; PAY: number; "R/B": number; DEB: number; UNK: number }[] = [];
  for (let lo = 0; lo < 180; lo += 2) incBins.push({ lo, hi: lo + 2, PAY: 0, "R/B": 0, DEB: 0, UNK: 0 });
  const regimes: Record<string, Record<string, number>> = {};
  const owners = new Map<string, { owner: string; total: number; PAY: number; active: number; DEB: number; "R/B": number }>();
  for (const r of onOrbitRows) {
    const t = (types as readonly string[]).includes(r.OBJECT_TYPE) ? (r.OBJECT_TYPE as (typeof types)[number]) : "UNK";
    const ap = Number(r.APOGEE);
    const pe = Number(r.PERIGEE);
    const per = Number(r.PERIOD);
    const inc = Number(r.INCLINATION);
    if (Number.isFinite(ap) && Number.isFinite(pe) && r.APOGEE !== "" && per > 0) {
      const mean = (ap + pe) / 2;
      const bin = altBins.find((b) => mean >= b.lo && mean < b.hi);
      if (bin) bin[t]++;
      const ecc = (ap - pe) / (ap + pe + 2 * 6378.137);
      const reg = regimeOf(pe, ap, ecc, per);
      regimes[reg] ??= { PAY: 0, "R/B": 0, DEB: 0, UNK: 0 };
      regimes[reg][t]++;
    } else {
      regimes.UNKNOWN ??= { PAY: 0, "R/B": 0, DEB: 0, UNK: 0 };
      regimes.UNKNOWN[t]++;
    }
    if (Number.isFinite(inc) && r.INCLINATION !== "") {
      const bin = incBins[Math.min(89, Math.floor(inc / 2))];
      if (bin) bin[t]++;
    }
    const o = owners.get(r.OWNER) ?? { owner: r.OWNER, total: 0, PAY: 0, active: 0, DEB: 0, "R/B": 0 };
    o.total++;
    if (t === "PAY") o.PAY++;
    if (t === "DEB") o.DEB++;
    if (t === "R/B") o["R/B"]++;
    if (t === "PAY" && "+PBSX".includes(r.OPS_STATUS_CODE) && r.OPS_STATUS_CODE !== "") o.active++;
    owners.set(r.OWNER, o);
  }

  const stats = {
    generatedAt: catalog.generatedAt,
    satcatFetchedAt: sources.find((s) => s.name === "CelesTrak SATCAT")?.fetchedAt,
    totals: {
      everCataloged: satcat.length,
      onOrbit: onOrbitRows.length,
      onOrbitByType: byType,
      decayed: satcat.filter((r) => r.DECAY_DATE).length,
      activeCelestrak: activeIds.size,
      launches: launches.length,
    },
    population,
    launchesByYear: [...launchesByYear.values()].sort((a, b) => a.year - b.year),
    decaysByYear: [...decaysByYear.entries()].map(([year, n]) => ({ year, n })).sort((a, b) => a.year - b.year),
    altitude: altBins,
    inclination: incBins,
    regimes,
    owners: [...owners.values()].sort((a, b) => b.total - a.total).slice(0, 24),
  };
  await writeFile(join(OUT, "stats.json"), JSON.stringify(stats));
  await writeFile(join(OUT, "launches.json"), JSON.stringify({ generatedAt: catalog.generatedAt, launches }));
  console.log(`stats.json, launches.json: ${launches.length} launches`);

  // ── codes.json ──────────────────────────────────────────────
  const sites = htmlTable(await cached("launchsites.html", `${CELESTRAK}/satcat/launchsites.php`)).filter((r) => /^[A-Z0-9]{2,6}$/.test(r[0]));
  const ownersTable = htmlTable(await cached("sources.html", `${CELESTRAK}/satcat/sources.php`)).filter((r) => /^[A-Z0-9/-]{1,6}$/.test(r[0]));
  await writeFile(join(OUT, "codes.json"), JSON.stringify({ sites: Object.fromEntries(sites.map((r) => [r[0], r[1]])), owners: Object.fromEntries(ownersTable.map((r) => [r[0], r[1]])) }));
  console.log(`codes.json: ${sites.length} sites, ${ownersTable.length} owners`);

  // ── conjunctions.json (SOCRATES) ────────────────────────────
  const soc = await cached("socrates.csv", `${CELESTRAK}/SOCRATES/sort-minRange.csv`, { maxBytes: 3_000_000, name: "CelesTrak SOCRATES (sorted by minimum range)", note: "TLE-based screening by CelesTrak; not an operational conjunction assessment." });
  const conj = parseSocrates(soc, Date.now(), 250);
  await writeFile(join(OUT, "conjunctions.json"), JSON.stringify({ fetchedAt: sources.find((s) => s.name.startsWith("CelesTrak SOCRATES"))?.fetchedAt, url: `${CELESTRAK}/SOCRATES/`, rows: conj }));
  console.log(`conjunctions.json: ${conj.length} encounters`);

  // ── cities.json (GeoNames) ──────────────────────────────────
  const geo = join(ROOT, "data/geonames");
  if (existsSync(join(geo, "cities500.txt"))) {
    const countries = new Map<string, string>();
    for (const line of (await readFile(join(geo, "countryInfo.txt"), "utf8")).split("\n")) {
      if (!line || line.startsWith("#")) continue;
      const f = line.split("\t");
      countries.set(f[0], f[4]);
    }
    const cities: [string, string, number, number, number, number][] = [];
    for (const line of (await readFile(join(geo, "cities500.txt"), "utf8")).split("\n")) {
      const f = line.split("\t");
      const pop = Number(f[14]);
      if (!(pop >= 100_000)) continue;
      const elev = Number(f[15] || f[16]) || 0;
      cities.push([f[2] || f[1], countries.get(f[8]) ?? f[8], round(Number(f[4]), 4), round(Number(f[5]), 4), Math.max(0, elev), pop]);
    }
    cities.sort((a, b) => b[5] - a[5]);
    await writeFile(join(OUT, "cities.json"), JSON.stringify({ source: "GeoNames (CC BY 4.0), cities with population ≥ 100,000", fields: ["name", "country", "lat", "lon", "elevation_m", "population"], rows: cities }));
    console.log(`cities.json: ${cities.length} cities`);
  } else console.warn("data/geonames/cities500.txt missing: cities.json not rebuilt (download from https://download.geonames.org/export/dump/)");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
