// The catalogue as it travels from the data scripts (and /api/elements) to the browser, plus the
// rules that turn CelesTrak and SATCAT fields into the categories drawn on the globe.
//
// Every category comes from a sourced field: SATCAT's OBJECT_TYPE (PAY, R/B, DEB, UNK), CelesTrak's
// "active" list, and membership of CelesTrak's thematic groups. Nothing is guessed from names except
// the crew and cargo vehicles inside CelesTrak's "stations" group, which are matched by vehicle name.

export const CELESTRAK = "https://celestrak.org";

/** Element sets fetched to place objects. Together they cover most of the on-orbit catalogue. */
export const ELEMENT_QUERIES = [
  { key: "active", query: "GROUP=active", label: "Active satellites" },
  { key: "debris", query: "NAME=DEB", label: "Objects named DEB (cataloged debris)" },
  { key: "rocket", query: "NAME=R/B", label: "Objects named R/B (rocket bodies)" },
  { key: "gpz", query: "SPECIAL=gpz-plus", label: "GEO protected zone plus (includes retired GEO satellites)" },
] as const;

/** Thematic CelesTrak groups used for tagging. Index in this list is the tag id. */
export const GROUPS = [
  { key: "stations", label: "Space stations and visitors" },
  { key: "visual", label: "Brightest (naked-eye) objects" },
  { key: "gps-ops", label: "GPS operational" },
  { key: "glo-ops", label: "GLONASS operational" },
  { key: "galileo", label: "Galileo" },
  { key: "beidou", label: "BeiDou" },
  { key: "sbas", label: "Satellite-based augmentation" },
  { key: "weather", label: "Weather" },
  { key: "resource", label: "Earth resources" },
  { key: "planet", label: "Planet" },
  { key: "sar", label: "Synthetic aperture radar" },
  { key: "science", label: "Space and Earth science" },
  { key: "geodetic", label: "Geodetic" },
  { key: "starlink", label: "Starlink" },
  { key: "oneweb", label: "OneWeb" },
  { key: "kuiper", label: "Project Kuiper" },
  { key: "qianfan", label: "Qianfan" },
  { key: "hulianwang", label: "Hulianwang" },
  { key: "iridium-NEXT", label: "Iridium NEXT" },
  { key: "globalstar", label: "Globalstar" },
  { key: "orbcomm", label: "ORBCOMM" },
  { key: "geo", label: "Active geosynchronous" },
  { key: "intelsat", label: "Intelsat" },
  { key: "ses", label: "SES" },
  { key: "eutelsat", label: "Eutelsat" },
  { key: "other-comm", label: "Other communications" },
  { key: "x-comm", label: "Experimental communications" },
  { key: "tdrss", label: "Tracking and data relay" },
  { key: "military", label: "Miscellaneous military" },
  { key: "cubesat", label: "CubeSats" },
  { key: "amateur", label: "Amateur radio" },
  { key: "engineering", label: "Engineering" },
  { key: "education", label: "Education" },
  { key: "cosmos-2251-debris", label: "Cosmos 2251 debris (2009 collision)" },
  { key: "iridium-33-debris", label: "Iridium 33 debris (2009 collision)" },
  { key: "fengyun-1c-debris", label: "Fengyun-1C debris (2007 ASAT test)" },
  { key: "cosmos-1408-debris", label: "Cosmos 1408 debris (2021 ASAT test)" },
  { key: "last-30-days", label: "Launched in the last 30 days" },
] as const;
export type GroupKey = (typeof GROUPS)[number]["key"];
export const groupIndex = (k: GroupKey) => GROUPS.findIndex((g) => g.key === k);

export const CATEGORIES = [
  { id: "station", label: "Space stations", color: "#EAF4FF", note: "Crewed stations: the ISS and China's Tiangong (CSS)." },
  { id: "visiting", label: "Crew & cargo vehicles", color: "#00E5FF", note: "Spacecraft in CelesTrak's stations group matched by vehicle name (Soyuz, Dragon, Shenzhou, Progress, Tianzhou, Cygnus…)." },
  { id: "comms", label: "Communications", color: "#38BDF8", note: "Active payloads in CelesTrak's communications groups." },
  { id: "navigation", label: "Navigation", color: "#4ADE80", note: "GPS, GLONASS, Galileo, BeiDou and augmentation satellites." },
  { id: "weather", label: "Weather", color: "#5EEAD4", note: "CelesTrak weather group." },
  { id: "earthobs", label: "Earth observation", color: "#F472B6", note: "Earth resources, Planet and radar imaging groups." },
  { id: "science", label: "Science & geodesy", color: "#A78BFA", note: "CelesTrak science and geodetic groups." },
  { id: "payload", label: "Other active payloads", color: "#93C5FD", note: "On CelesTrak's active list but in no thematic group used here (military, CubeSats, technology demos…)." },
  { id: "inactive", label: "Payloads not listed active", color: "#64748B", note: "Payloads absent from CelesTrak's active list: mostly retired spacecraft. Status is not always known." },
  { id: "rocket", label: "Rocket bodies", color: "#FFB547", note: "SATCAT object type R/B: spent upper stages left in orbit." },
  { id: "debris", label: "Debris", color: "#FF4057", note: "SATCAT object type DEB: cataloged fragments and mission-related debris." },
  { id: "unknown", label: "Unknown type", color: "#94A3B8", note: "SATCAT object type UNK." },
] as const;
export type CategoryId = (typeof CATEGORIES)[number]["id"];
export const catIndex = (id: CategoryId) => CATEGORIES.findIndex((c) => c.id === id);
export const CAT = Object.fromEntries(CATEGORIES.map((c, i) => [c.id, i])) as Record<CategoryId, number>;

/** NORAD ids of the two crewed space stations' core modules. */
export const ISS_ID = 25544;
export const CSS_ID = 48274;
const STATION_IDS = new Set([ISS_ID, CSS_ID]);
const VISITING = /SOYUZ|PROGRESS|DRAGON|SHENZHOU|TIANZHOU|CYGNUS|STARLINER|HTV|DREAM CHASER/;

const COMMS = new Set<string>(["starlink", "oneweb", "kuiper", "qianfan", "hulianwang", "iridium-NEXT", "globalstar", "orbcomm", "geo", "intelsat", "ses", "eutelsat", "other-comm", "x-comm", "tdrss", "amateur"]);
const NAV = new Set<string>(["gps-ops", "glo-ops", "galileo", "beidou", "sbas"]);
const EO = new Set<string>(["resource", "planet", "sar"]);
const SCI = new Set<string>(["science", "geodetic"]);

export function classify(o: { id: number; name: string; type: string; active: boolean; groups: number[] }): CategoryId {
  if (o.type === "DEB") return "debris";
  if (o.type === "R/B") return "rocket";
  if (o.type === "UNK") return "unknown";
  if (STATION_IDS.has(o.id)) return "station";
  const keys = new Set(o.groups.map((g) => GROUPS[g].key as string));
  if (keys.has("stations") && VISITING.test(o.name.toUpperCase())) return "visiting";
  if (!o.active) return "inactive";
  // Order matters: a satellite can be in several groups (e.g. weather and geo).
  for (const k of keys) if (NAV.has(k)) return "navigation";
  if (keys.has("weather")) return "weather";
  for (const k of keys) if (EO.has(k)) return "earthobs";
  for (const k of keys) if (SCI.has(k)) return "science";
  for (const k of keys) if (COMMS.has(k)) return "comms";
  return "payload";
}

/** Big constellations, by the CelesTrak group that defines them. */
export const CONSTELLATIONS = [
  { group: "starlink", label: "Starlink", operator: "SpaceX", purpose: "Broadband internet" },
  { group: "oneweb", label: "OneWeb", operator: "Eutelsat OneWeb", purpose: "Broadband internet" },
  { group: "kuiper", label: "Project Kuiper", operator: "Amazon", purpose: "Broadband internet" },
  { group: "qianfan", label: "Qianfan", operator: "Shanghai Spacecom Satellite Technology", purpose: "Broadband internet" },
  { group: "hulianwang", label: "Guowang (Hulianwang)", operator: "China Satellite Network Group", purpose: "Broadband internet" },
  { group: "iridium-NEXT", label: "Iridium NEXT", operator: "Iridium", purpose: "Voice and data relay" },
  { group: "globalstar", label: "Globalstar", operator: "Globalstar", purpose: "Voice and data relay" },
  { group: "gps-ops", label: "GPS", operator: "U.S. Space Force", purpose: "Navigation" },
  { group: "glo-ops", label: "GLONASS", operator: "Roscosmos", purpose: "Navigation" },
  { group: "galileo", label: "Galileo", operator: "EU / ESA", purpose: "Navigation" },
  { group: "beidou", label: "BeiDou", operator: "China (CNSA / CSNO)", purpose: "Navigation" },
] as const;

/* ── Transport format ─────────────────────────────────────────── */

export type Source = { name: string; url: string; fetchedAt: string; note?: string };

/** Column-oriented catalogue: one array per field, all the same length. */
export type CatalogColumns = {
  id: number[];
  name: string[];
  cospar: string[];
  /** Element epoch, ms since 1970 UTC. */
  epoch: number[];
  mm: number[];
  ecc: number[];
  inc: number[];
  raan: number[];
  argp: number[];
  ma: number[];
  bstar: number[];
  ndot: number[];
  nddot: number[];
  rev: number[];
  type: string[];
  cat: number[];
  ops: string[];
  owner: string[];
  launch: string[];
  site: string[];
  rcs: (number | null)[];
  groups: number[][];
};

export type CatalogFile = {
  version: 1;
  generatedAt: string;
  sources: Source[];
  /** Objects SATCAT lists as in Earth orbit, by type, including those without public elements. */
  onOrbit: { total: number; byType: Record<string, number>; withElements: number; noElementsAvailable: number };
  cols: CatalogColumns;
};

/** Live element update from /api/elements: elements only, merged into the snapshot by NORAD id. */
export type ElementsUpdate = {
  fetchedAt: string;
  sources: Source[];
  cols: Pick<CatalogColumns, "id" | "name" | "cospar" | "epoch" | "mm" | "ecc" | "inc" | "raan" | "argp" | "ma" | "bstar" | "ndot" | "nddot" | "rev">;
  activeIds: number[];
  error?: string;
  /** Element sets that could not be refreshed (their snapshot copies stay in use). */
  partial?: string[];
};

/** One row of CelesTrak GP CSV, parsed. */
export type GpRow = {
  id: number;
  name: string;
  cospar: string;
  epoch: number;
  mm: number;
  ecc: number;
  inc: number;
  raan: number;
  argp: number;
  ma: number;
  bstar: number;
  ndot: number;
  nddot: number;
  rev: number;
};

/** CelesTrak epochs are UTC without a zone suffix. */
export function parseEpoch(s: string) {
  return Date.parse(/[zZ]|[+-]\d\d:\d\d$/.test(s) ? s : `${s}Z`);
}

export function gpRow(r: Record<string, string>): GpRow | null {
  const id = Number(r.NORAD_CAT_ID);
  const epoch = parseEpoch(r.EPOCH);
  const mm = Number(r.MEAN_MOTION);
  if (!Number.isFinite(id) || !Number.isFinite(epoch) || !(mm > 0)) return null;
  return {
    id,
    name: r.OBJECT_NAME,
    cospar: r.OBJECT_ID,
    epoch,
    mm,
    ecc: Number(r.ECCENTRICITY),
    inc: Number(r.INCLINATION),
    raan: Number(r.RA_OF_ASC_NODE),
    argp: Number(r.ARG_OF_PERICENTER),
    ma: Number(r.MEAN_ANOMALY),
    bstar: Number(r.BSTAR),
    ndot: Number(r.MEAN_MOTION_DOT),
    nddot: Number(r.MEAN_MOTION_DDOT),
    rev: Number(r.REV_AT_EPOCH) || 0,
  };
}

/** Celestrak query URL for one element set in CSV. */
export const gpUrl = (query: string) => `${CELESTRAK}/NORAD/elements/gp.php?${query}&FORMAT=CSV`;
