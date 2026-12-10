// The closest upcoming approaches from CelesTrak SOCRATES, refreshed at most every 8 hours
// (SOCRATES itself is recomputed a few times a day).
import { fetchSocratesHead, parseSocrates, SOCRATES_URL, type ConjunctionsFile } from "@/lib/catalog/socrates";

const TTL = 8 * 3600 * 1000;
let cache: { at: number; body: ConjunctionsFile } | null = null;

export async function GET() {
  if (!cache || Date.now() - cache.at > TTL) {
    try {
      const csv = await fetchSocratesHead(2_500_000, { headers: { "User-Agent": "ORBITAL/0.1 (educational orbital visualisation)" }, cache: "no-store" });
      cache = { at: Date.now(), body: { fetchedAt: new Date().toISOString(), url: SOCRATES_URL, rows: parseSocrates(csv, Date.now(), 250), live: true } };
    } catch (e) {
      if (!cache) return Response.json({ error: (e as Error).message }, { status: 502, headers: { "Cache-Control": "no-store" } });
    }
  }
  const remaining = Math.max(60, Math.floor((TTL - (Date.now() - cache.at)) / 1000));
  return Response.json(cache.body, { headers: { "Cache-Control": `public, s-maxage=${remaining}, stale-while-revalidate=1800` } });
}
