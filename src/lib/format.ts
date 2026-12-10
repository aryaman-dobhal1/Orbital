const pad = (n: number, w = 2) => String(Math.floor(Math.abs(n))).padStart(w, "0");

export function fmtUtc(ms: number, withSeconds = true) {
  const d = new Date(ms);
  if (!Number.isFinite(d.getTime())) return "—";
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}${withSeconds ? `:${pad(d.getUTCSeconds())}` : ""}`;
}
export const fmtTime = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
};
export const fmtDate = (ms: number) => fmtUtc(ms).slice(0, 10);

/** Local time for pass predictions, which people plan around. */
export function fmtLocal(ms: number, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" }) {
  return new Date(ms).toLocaleString(undefined, opts);
}

export function fmtDuration(s: number) {
  const a = Math.abs(s);
  if (a < 60) return `${a.toFixed(0)} s`;
  if (a < 3600) return `${Math.floor(a / 60)} min ${pad(a % 60)} s`;
  if (a < 86400 * 2) return `${Math.floor(a / 3600)} h ${pad((a % 3600) / 60)} min`;
  return `${(a / 86400).toFixed(1)} days`;
}

export function fmtAge(ms: number) {
  const a = Math.abs(ms) / 1000;
  const s = a < 90 ? `${a.toFixed(0)} s` : a < 5400 ? `${(a / 60).toFixed(0)} min` : a < 86400 * 2 ? `${(a / 3600).toFixed(1)} h` : `${(a / 86400).toFixed(1)} days`;
  return ms >= 0 ? `${s} ago` : `in ${s}`;
}

export const fmtNum = (n: number, d = 0) => (Number.isFinite(n) ? n.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d }) : "—");
export const fmtKm = (n: number, d = 0) => `${fmtNum(n, d)} km`;

export function fmtCountdown(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return d ? `${d}d ${pad(h)}:${pad(m)}:${pad(sec)}` : `${pad(h)}:${pad(m)}:${pad(sec)}`;
}

export function fmtLat(lat: number, d = 2) {
  return `${Math.abs(lat).toFixed(d)}° ${lat >= 0 ? "N" : "S"}`;
}
export function fmtLon(lon: number, d = 2) {
  return `${Math.abs(lon).toFixed(d)}° ${lon >= 0 ? "E" : "W"}`;
}
