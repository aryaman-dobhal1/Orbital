// Fresh GP elements from CelesTrak, merged in the browser over the build-time snapshot.
// CelesTrak asks clients to fetch each data set at most once every two hours, so responses are cached
// in memory per server instance and at the CDN (s-maxage) for that long.
import { parseCsv } from "@/lib/catalog/csv";
import { ELEMENT_QUERIES, gpRow, gpUrl, type ElementsUpdate, type GpRow } from "@/lib/catalog/schema";

const TTL = 2 * 3600 * 1000;
let cache: { at: number; body: ElementsUpdate } | null = null;
let inflight: Promise<ElementsUpdate> | null = null;

async function build(): Promise<ElementsUpdate> {
  const rows = new Map<number, GpRow>();
  const activeIds: number[] = [];
  const sources: ElementsUpdate["sources"] = [];
  const errors: string[] = [];
  for (const q of ELEMENT_QUERIES) {
    const url = gpUrl(q.query);
    const res = await fetch(url, { headers: { "User-Agent": "ORBITAL/0.1 (educational orbital visualisation)" }, cache: "no-store" });
    const text = await res.text();
    // CelesTrak answers 403 "GP data has not updated since your last successful download" when asked
    // twice in one update cycle; any single set failing leaves the snapshot's copy in place.
    if (!res.ok || /^Invalid query|^No GP data|has not updated/.test(text)) {
      errors.push(`${q.key}: ${res.ok ? text.slice(0, 80) : `HTTP ${res.status} ${text.slice(0, 80)}`}`.trim());
      continue;
    }
    for (const r of parseCsv(text)) {
      const g = gpRow(r);
      if (!g) continue;
      if (q.key === "active") activeIds.push(g.id);
      const prev = rows.get(g.id);
      if (!prev || g.epoch > prev.epoch) rows.set(g.id, g);
    }
    sources.push({ name: `CelesTrak GP: ${q.label}`, url, fetchedAt: new Date().toISOString() });
  }
  if (rows.size === 0) throw new Error(errors.join("; ") || "no element sets");
  const cols: ElementsUpdate["cols"] = { id: [], name: [], cospar: [], epoch: [], mm: [], ecc: [], inc: [], raan: [], argp: [], ma: [], bstar: [], ndot: [], nddot: [], rev: [] };
  for (const g of rows.values()) for (const k of Object.keys(cols) as (keyof typeof cols)[]) (cols[k] as unknown[]).push(g[k]);
  return { fetchedAt: new Date().toISOString(), sources, cols, activeIds, ...(errors.length ? { partial: errors } : {}) };
}

export async function GET() {
  if (!cache || Date.now() - cache.at > TTL) {
    try {
      inflight ??= build();
      cache = { at: Date.now(), body: await inflight };
    } catch (e) {
      // Serve the last good copy if there is one; otherwise tell the client to stay on its snapshot.
      if (!cache) return Response.json({ error: (e as Error).message }, { status: 502, headers: { "Cache-Control": "no-store" } });
    } finally {
      inflight = null;
    }
  }
  const age = Math.floor((Date.now() - cache.at) / 1000);
  const remaining = Math.max(60, TTL / 1000 - age);
  return Response.json(cache.body, { headers: { "Cache-Control": `public, s-maxage=${remaining}, stale-while-revalidate=600` } });
}
