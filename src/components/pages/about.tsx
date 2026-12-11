"use client";

import { useCatalog, useSimTime } from "@/lib/hooks/use-orbital";
import { elementAgeDays } from "@/lib/orbit/sgp4";
import { ISS_ENLARGEMENT } from "@/components/globe/models";
import { fmtAge, fmtNum, fmtUtc } from "@/lib/format";
import { useRouteMode } from "@/components/shell/use-route-mode";
import { PageHead, Sheet } from "./dock";

function H2({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="display mb-3 mt-12 scroll-mt-20 text-[21px] text-white">
      {children}
    </h2>
  );
}
function P({ children }: { children: React.ReactNode }) {
  return <p className="mb-3 text-[15px] leading-[1.7] text-silver">{children}</p>;
}
function A({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="text-blue underline decoration-blue/30 underline-offset-2 hover:text-white">
      {children}
    </a>
  );
}

export function AboutPage() {
  const cat = useCatalog();
  const t = useSimTime(0.2);
  useRouteMode("explore");
  const median = cat ? elementAgeDays(cat.medianEpoch(), Date.now()) : null;
  void t;
  return (
    <Sheet>
      <div className="max-w-[42rem]">
        <PageHead title="Data and methods">Where every number in Orbital comes from, how positions are computed, and what to trust them for.</PageHead>

        <H2 id="freshness">How fresh the data is</H2>
        {cat ? (
          <dl className="panel mb-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 p-5 text-[14px]">
            <dt className="text-silver">Catalogue snapshot built</dt>
            <dd className="num text-white">
              {fmtUtc(Date.parse(cat.generatedAt), false)} UTC ({fmtAge(Date.now() - Date.parse(cat.generatedAt))})
            </dd>
            <dt className="text-silver">Live element refresh</dt>
            <dd className="text-white">
              {cat.live.state === "live" ? (
                <>
                  Fetched {fmtAge(Date.now() - Date.parse(cat.live.fetchedAt ?? ""))}, {fmtNum(cat.live.updated ?? 0)} orbits updated
                </>
              ) : cat.live.state === "loading" ? (
                "Checking…"
              ) : (
                <>Not available ({cat.live.message ?? "unknown error"}); using the snapshot</>
              )}
            </dd>
            <dt className="text-silver">Objects with public elements</dt>
            <dd className="num text-white">
              {fmtNum(cat.n)} of {fmtNum(cat.onOrbit.total)} in orbit
            </dd>
            <dt className="text-silver">Typical element age now</dt>
            <dd className="num text-white">{median !== null ? `${median.toFixed(1)} days` : "—"}</dd>
          </dl>
        ) : (
          <P>Loading…</P>
        )}
        <P>Orbital elements come from CelesTrak, which republishes the U.S. Space Force&apos;s public catalogue. The server refreshes them at most every two hours, as CelesTrak asks. If that fails, everything keeps working from the snapshot saved when the site was built.</P>

        <H2>Sources</H2>
        <ul className="mb-3 list-disc space-y-2 pl-5 text-[15px] leading-[1.6] text-silver marker:text-dim">
          <li>
            Orbits: <A href="https://celestrak.org/NORAD/documentation/gp-data-formats.php">CelesTrak general perturbations (GP) elements</A>, in OMM form.
          </li>
          <li>
            Names, owners, launch dates, object types and decay dates: the <A href="https://celestrak.org/satcat/">CelesTrak SATCAT</A>.
          </li>
          <li>
            Groups such as Starlink, GPS or the Fengyun-1C debris: <A href="https://celestrak.org/NORAD/elements/">CelesTrak&apos;s element groups</A>.
          </li>
          <li>
            Close approaches: <A href="https://celestrak.org/SOCRATES/">CelesTrak SOCRATES</A>, refreshed at most every eight hours.
          </li>
          <li>
            Cities for pass predictions: <A href="https://www.geonames.org/">GeoNames</A>, licensed CC BY 4.0.
          </li>
          <li>
            Earth imagery: NASA Blue Marble for the daytime surface; night lights, clouds and surface detail from <A href="https://www.solarsystemscope.com/textures/">Solar System Scope</A> (CC BY 4.0), based on NASA imagery.
          </li>
          <li>Mission descriptions appear only for a small set of notable objects, each with its source linked. Every other object shows catalogue facts and links to its public records.</li>
        </ul>

        <H2>How positions are computed</H2>
        <P>
          Every position is computed in your browser with SGP4, the model the public elements are made for, using <A href="https://github.com/shashwatak/satellite-js">satellite.js</A>. A background worker runs SGP4 for the whole catalogue every few seconds of simulated time. Between those updates the graphics card moves each object along a two-body orbit fitted to its SGP4 state, which stays within a few kilometres of SGP4 in that time. The object you select always uses SGP4 directly.
        </P>
        <P>Pass predictions search each satellite&apos;s elevation above your location to the second. They use a cylindrical Earth shadow and count a pass as visible when the satellite is sunlit, at least 10° up, and the Sun is at least 6° below your horizon. They don&apos;t predict brightness or weather.</P>

        <H2>How accurate it is</H2>
        <P>
          Public elements are a fit to tracking data, not a measurement. Near their epoch, SGP4 positions are typically good to about a kilometre; the error grows by one to a few kilometres a day, faster for low orbits when solar activity swells the atmosphere. Satellites that manoeuvre jump away from their old elements until new ones are published.
        </P>
        <P>That&apos;s why every object shows its element age, and the time bar warns as you move further from the data: fresh under 1.5 days, aging under 5, stale under 20, and unreliable beyond that. Years into the past or future the positions are meaningless; the time machine is for exploring orbits, not reconstructing history.</P>

        <H2>What is exaggerated</H2>
        <ul className="mb-3 list-disc space-y-2 pl-5 text-[15px] leading-[1.6] text-silver marker:text-dim">
          <li>Markers. Each dot is drawn thousands of times larger than the object, so the sky looks far more crowded than it is.</li>
          <li>Spacecraft models. The ISS model is enlarged about {fmtNum(ISS_ENLARGEMENT)}× and simplified; other models are generic shapes by object type.</li>
          <li>Not exaggerated: the Earth, altitudes, orbits, ground tracks and the Sun&apos;s direction are all to scale and real.</li>
        </ul>

        <H2>Live tracking and simulation</H2>
        <P>&quot;Live&quot; in the time bar means the clock shows the present at real speed. Any other speed, or any other moment, is simulated: the same physics run from the same elements, labelled in amber. The Simulation lab is different again: its orbit is entirely hypothetical, drawn in violet, and never mixed with tracked objects.</P>
        <P>The analytics page can extend the population chart into the future. Those lines are simple extrapolations of the last five years, labelled hypothetical, not forecasts.</P>

        <H2>Privacy</H2>
        <P>Your location, starred objects and settings stay in this browser&apos;s storage. Pass predictions are computed on your device; no location is sent to any server. Sounds are synthesised in the browser and are artistic: space itself is silent.</P>

        <H2>Licences</H2>
        <P>
          Orbital data from CelesTrak is used under its <A href="https://celestrak.org/webmaster.php">terms of use</A>. GeoNames and Solar System Scope material is used under CC BY 4.0. NASA imagery is in the public domain.
        </P>
      </div>
    </Sheet>
  );
}
