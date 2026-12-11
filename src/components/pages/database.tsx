"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Eye, Globe2, GitCompareArrows, Search, Star, X } from "lucide-react";
import { useCatalog, useSimTime } from "@/lib/hooks/use-orbital";
import { select, toggleFavorite, useStore } from "@/state/store";
import { CATEGORIES } from "@/lib/catalog/schema";
import { REGIMES, type Catalog } from "@/lib/catalog/catalog";
import { elementAgeDays, freshness } from "@/lib/orbit/sgp4";
import { fmtNum } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useRouteMode } from "@/components/shell/use-route-mode";
import { MissionNote, ObjectFacts, REGIME_LABEL, Telemetry, useCodes } from "@/components/panels/object-panel";
import { PageHead, Sheet, Note } from "./dock";

type SortKey = "name" | "id" | "launch" | "perigee" | "inc" | "age";
const PAGE = 60;

const TYPE: Record<string, string> = { PAY: "Payload", "R/B": "Rocket body", DEB: "Debris", UNK: "Unknown" };

function useDossierId() {
  const [id, setId] = useState<number | null>(null);
  useEffect(() => {
    const read = () => {
      const v = Number(new URLSearchParams(window.location.search).get("id"));
      setId(v || null);
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const open = (v: number | null) => {
    const u = new URL(window.location.href);
    if (v) u.searchParams.set("id", String(v));
    else u.searchParams.delete("id");
    window.history.pushState(null, "", u);
    setId(v);
  };
  return [id, open] as const;
}

export function DatabasePage() {
  const cat = useCatalog();
  const codes = useCodes();
  const favorites = useStore((s) => s.favorites);
  const multi = useStore((s) => s.multi);
  const [q, setQ] = useState("");
  const [cats, setCats] = useState<number[]>([]);
  const [regime, setRegime] = useState<number | null>(null);
  const [owner, setOwner] = useState("");
  const [starred, setStarred] = useState(false);
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: "launch", dir: -1 });
  const [limit, setLimit] = useState(PAGE);
  const [dossier, openDossier] = useDossierId();
  const t = useSimTime(0.2);
  useRouteMode("explore");

  const owners = useMemo(() => {
    if (!cat) return [];
    const n = new Map<string, number>();
    for (const o of cat.cols.owner) if (o) n.set(o, (n.get(o) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1]);
  }, [cat]);

  const rows = useMemo(() => {
    if (!cat) return [];
    const s = q.trim().toLowerCase();
    const out: number[] = [];
    for (let i = 0; i < cat.n; i++) {
      if (cats.length && !cats.includes(cat.cols.cat[i])) continue;
      if (regime !== null && cat.regime[i] !== regime) continue;
      if (owner && cat.cols.owner[i] !== owner) continue;
      if (starred && !favorites.includes(cat.cols.id[i])) continue;
      if (s && !cat.searchKey[i].includes(s)) continue;
      out.push(i);
    }
    const c = cat.cols;
    const key: Record<SortKey, (i: number) => number | string> = {
      name: (i) => c.name[i],
      id: (i) => c.id[i],
      launch: (i) => c.launch[i] || "0",
      perigee: (i) => cat.perigee[i],
      inc: (i) => c.inc[i],
      age: (i) => -c.epoch[i],
    };
    const f = key[sort.k];
    out.sort((a, b) => {
      const x = f(a);
      const y = f(b);
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
    });
    return out;
  }, [cat, q, cats, regime, owner, starred, favorites, sort]);

  useEffect(() => setLimit(PAGE), [q, cats, regime, owner, starred, sort]);

  if (!cat)
    return (
      <Sheet>
        <PageHead title="Database">Loading the catalogue…</PageHead>
      </Sheet>
    );

  const head = (k: SortKey, label: string, right = false) => (
    <th className={cn("px-2 py-2 font-normal", right && "text-right")} aria-sort={sort.k === k ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button type="button" className={cn("inline-flex items-center gap-1 hover:text-white", sort.k === k ? "text-white" : "text-silver")} onClick={() => setSort((s) => ({ k, dir: s.k === k ? (-s.dir as 1 | -1) : k === "name" || k === "id" ? 1 : -1 }))}>
        {label}
        {sort.k === k && (sort.dir === 1 ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
      </button>
    </th>
  );

  return (
    <Sheet aside={dossier !== null}>
      <PageHead title="Database">
        Every cataloged object with public orbital elements: <span className="num text-white">{fmtNum(cat.n)}</span> of the {fmtNum(cat.onOrbit.total)} that SATCAT lists in orbit. Of the rest, {fmtNum(cat.onOrbit.noElementsAvailable)} have no public elements, mostly classified payloads, and{" "}
        {fmtNum(Math.max(0, cat.onOrbit.total - cat.onOrbit.withElements - cat.onOrbit.noElementsAvailable))} have no current elements on CelesTrak, almost all of them old debris.
      </PageHead>

      <div className="flex flex-col gap-3">
        <label className="relative block max-w-xl">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-dim" />
          <input className="field !py-2.5 !pl-9 !text-[14px]" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, NORAD id, COSPAR id or owner code" aria-label="Search the catalogue" />
        </label>
        <div className="flex flex-wrap gap-1">
          {CATEGORIES.map((c, k) => (
            <button key={c.id} type="button" className="btn btn-sm" aria-pressed={cats.includes(k)} onClick={() => setCats((v) => (v.includes(k) ? v.filter((x) => x !== k) : [...v, k]))}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: c.color }} /> {c.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className="field !w-auto !py-1.5" value={regime ?? ""} onChange={(e) => setRegime(e.target.value === "" ? null : Number(e.target.value))} aria-label="Orbital regime">
            <option value="">Any orbit</option>
            {REGIMES.map((r, k) => (
              <option key={r} value={k}>
                {REGIME_LABEL[r]}
              </option>
            ))}
          </select>
          <select className="field !w-auto !max-w-[16rem] !py-1.5" value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Owner">
            <option value="">Any owner</option>
            {owners.map(([o, n]) => (
              <option key={o} value={o}>
                {codes?.owners[o] ?? o} ({fmtNum(n)})
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-sm" aria-pressed={starred} onClick={() => setStarred((v) => !v)}>
            <Star size={12} /> Starred ({favorites.length})
          </button>
          <span className="num ml-auto text-[13px] text-silver">{fmtNum(rows.length)} objects</span>
        </div>
      </div>

      {multi.length > 0 && <Compare ids={multi} codes={codes} />}

      <div className="panel mt-4 overflow-x-auto">
        <table className="w-full min-w-[820px] text-left text-[13px]">
          <thead className="border-b border-line text-[12px]">
            <tr>
              {head("name", "Name")}
              {head("id", "NORAD", true)}
              <th className="px-2 py-2 font-normal text-silver">Type</th>
              <th className="px-2 py-2 font-normal text-silver">Owner</th>
              {head("launch", "Launched")}
              {head("perigee", "Orbit, km", true)}
              {head("inc", "Incl.", true)}
              {head("age", "Elements", true)}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, limit).map((i) => {
              const c = cat.cols;
              const age = elementAgeDays(c.epoch[i], t);
              const fr = freshness(age);
              return (
                <tr key={c.id[i]} className={cn("cursor-pointer border-b border-line/60 transition-colors hover:bg-white/[0.04]", dossier === c.id[i] && "bg-white/[0.06]")} onClick={() => openDossier(c.id[i])}>
                  <td className="px-2 py-2">
                    <span className="flex items-center gap-2">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: CATEGORIES[c.cat[i]].color }} />
                      <button type="button" className="text-left text-white hover:underline" onClick={(e) => (e.stopPropagation(), openDossier(c.id[i]))}>
                        {c.name[i]}
                      </button>
                    </span>
                  </td>
                  <td className="num px-2 py-2 text-right text-silver">{c.id[i]}</td>
                  <td className="px-2 py-2 text-silver">{TYPE[c.type[i]] ?? c.type[i]}</td>
                  <td className="max-w-[12rem] truncate px-2 py-2 text-silver" title={codes?.owners[c.owner[i]]}>
                    {codes?.owners[c.owner[i]] ?? c.owner[i]}
                  </td>
                  <td className="num px-2 py-2 text-silver">{c.launch[i] || "—"}</td>
                  <td className="num px-2 py-2 text-right text-white">
                    {fmtNum(cat.perigee[i])} × {fmtNum(cat.apogee[i])}
                  </td>
                  <td className="num px-2 py-2 text-right text-silver">{fmtNum(c.inc[i], 1)}°</td>
                  <td className={cn("num px-2 py-2 text-right", fr.level === "fresh" ? "text-silver" : fr.level === "aging" ? "text-silver" : fr.level === "stale" ? "text-amber" : "text-red")}>{age.toFixed(1)} d</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <p className="px-4 py-8 text-center text-[14px] text-silver">Nothing matches. Try fewer filters or a shorter search.</p>}
      </div>
      {rows.length > limit && (
        <button type="button" className="btn mx-auto mt-4 flex" onClick={() => setLimit((l) => l + PAGE * 2)}>
          Show more ({fmtNum(rows.length - limit)} left)
        </button>
      )}
      <Note className="mt-6 max-w-2xl">
        Names, owners, launch dates and types come from the CelesTrak SATCAT. Orbits are derived from each object&apos;s mean elements. Element age is the time since the elements were fitted to tracking data; older elements give less accurate positions.
      </Note>

      {dossier !== null && <Dossier id={dossier} cat={cat} codes={codes} onClose={() => openDossier(null)} />}
    </Sheet>
  );
}

function Dossier({ id, cat, codes, onClose }: { id: number; cat: Catalog; codes: ReturnType<typeof useCodes>; onClose: () => void }) {
  const router = useRouter();
  const multi = useStore((s) => s.multi);
  const favorites = useStore((s) => s.favorites);
  const i = cat.indexOf(id);
  // Selecting (without flying) makes the frame loop compute this object's exact SGP4 state.
  useEffect(() => {
    if (i >= 0) select(id);
  }, [id, i]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  if (i < 0)
    return (
      <aside className="panel popover fixed inset-y-16 right-3 z-40 w-[min(26rem,calc(100vw-1.5rem))] p-5">
        <p className="text-[14px] text-white">No object with NORAD id {id} in the current catalogue.</p>
        <Note className="mt-2">It may have re-entered, or have no public elements.</Note>
        <button type="button" className="btn btn-sm mt-3" onClick={onClose}>
          Close
        </button>
      </aside>
    );
  const c = cat.cols;
  const fav = favorites.includes(id);
  return (
    <aside className="panel popover rise fixed bottom-3 right-3 top-16 z-40 flex w-[min(27rem,calc(100vw-1.5rem))] flex-col" aria-label={`Dossier: ${c.name[i]}`}>
      <header className="flex items-start gap-3 px-4 pb-3 pt-4">
        <span className="mt-[8px] h-2 w-2 shrink-0 rounded-full" style={{ background: CATEGORIES[c.cat[i]].color }} />
        <div className="min-w-0 flex-1">
          <p className="text-[12px] text-silver">{CATEGORIES[c.cat[i]].label}</p>
          <h2 className="display text-[20px] leading-tight text-white">{c.name[i]}</h2>
          <p className="num mt-0.5 text-[12px] text-dim">
            NORAD {c.id[i]}
            {c.cospar[i] ? `, COSPAR ${c.cospar[i]}` : ""}
          </p>
        </div>
        <button type="button" className={cn("p-1", fav ? "text-amber" : "text-dim hover:text-white")} aria-pressed={fav} aria-label={fav ? "Unstar" : "Star"} onClick={() => toggleFavorite(id)}>
          <Star size={16} fill={fav ? "currentColor" : "none"} />
        </button>
        <button type="button" className="p-1 text-dim hover:text-white" aria-label="Close dossier" onClick={onClose}>
          <X size={16} />
        </button>
      </header>
      <div className="flex flex-wrap gap-1 px-4 pb-3">
        <button type="button" className="btn btn-sm btn-solid" onClick={() => router.push(`/?sat=${id}`)}>
          <Globe2 size={12} /> Show on globe
        </button>
        <Link href={`/passes?sat=${id}`} className="btn btn-sm">
          <Eye size={12} /> Passes
        </Link>
        <button type="button" className="btn btn-sm" aria-pressed={multi.includes(id)} onClick={() => useStore.setState((s) => ({ multi: s.multi.includes(id) ? s.multi.filter((x) => x !== id) : [...s.multi, id].slice(-4) }))}>
          <GitCompareArrows size={12} /> {multi.includes(id) ? "In comparison" : "Compare"}
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto scroll-thin">
        <section className="border-t border-line px-4 py-3">
          <h3 className="mb-1.5 text-[12.5px] font-medium text-white/85">Position now</h3>
          <Telemetry index={i} />
        </section>
        <MissionNote id={id} cospar={c.cospar[i]} />
        <ObjectFacts index={i} codes={codes} />
      </div>
    </aside>
  );
}

function Compare({ ids, codes }: { ids: number[]; codes: ReturnType<typeof useCodes> }) {
  const cat = useCatalog()!;
  const t = useSimTime(0.2);
  const idx = ids.map((id) => cat.indexOf(id)).filter((i) => i >= 0);
  const rows: [string, (i: number) => string][] = [
    ["Type", (i) => TYPE[cat.cols.type[i]] ?? cat.cols.type[i]],
    ["Owner", (i) => codes?.owners[cat.cols.owner[i]] ?? cat.cols.owner[i]],
    ["Launched", (i) => cat.cols.launch[i] || "—"],
    ["Orbit", (i) => REGIME_LABEL[REGIMES[cat.regime[i]]]],
    ["Perigee × apogee", (i) => `${fmtNum(cat.perigee[i])} × ${fmtNum(cat.apogee[i])} km`],
    ["Period", (i) => `${fmtNum(cat.period[i], 1)} min`],
    ["Inclination", (i) => `${fmtNum(cat.cols.inc[i], 2)}°`],
    ["Element age", (i) => `${elementAgeDays(cat.cols.epoch[i], t).toFixed(1)} days`],
  ];
  return (
    <section className="panel mt-5 overflow-x-auto p-4" aria-label="Comparison">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-[14px] text-white">Comparing {idx.length}</h2>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => useStore.setState({ multi: [] })}>
          Clear
        </button>
      </div>
      <table className="w-full min-w-[560px] text-[13px]">
        <thead>
          <tr>
            <th />
            {idx.map((i) => (
              <th key={i} className="px-2 pb-2 text-left font-normal">
                <span className="flex items-center justify-between gap-2 text-white">
                  {cat.cols.name[i]}
                  <button type="button" className="text-dim hover:text-white" aria-label={`Remove ${cat.cols.name[i]}`} onClick={() => useStore.setState((s) => ({ multi: s.multi.filter((x) => x !== cat.cols.id[i]) }))}>
                    <X size={13} />
                  </button>
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([k, f]) => (
            <tr key={k} className="border-t border-line">
              <td className="py-1.5 pr-3 text-silver">{k}</td>
              {idx.map((i) => (
                <td key={i} className="num px-2 py-1.5 text-white">
                  {f(i)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <Note className="mt-2">Compared objects also get their orbits drawn together on the globe.</Note>
    </section>
  );
}
