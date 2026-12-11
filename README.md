# Orbital

Everything humans have put in orbit around Earth, on a 3D globe, positioned from public orbital elements.

About 32,000 objects are propagated with SGP4 in the browser: working satellites, dead ones, spent rocket stages and tracked debris. You can move the clock a week either way, follow a satellite, see when one passes over your city, and read where every number comes from.

## What's in it

| Page | What it does |
|---|---|
| Explore (`/`) | The full catalogue on the globe. Filter by kind, altitude, regime or constellation. Select anything to get its live position, trajectory, ground track, nearby objects and records. |
| ISS (`/iss`) | The space station (or Tiangong): position, speed, next orbital sunset and why it doesn't fall. |
| Passes (`/passes`) | When the ISS, Tiangong, Hubble or any object crosses your sky over the next ten days, and whether you can see it. Sky plot, replay and a browser reminder. |
| Debris (`/debris`) | Debris by altitude, and three events behind much of it (Fengyun-1C, Iridium–Cosmos, Cosmos 1408), with live counts of fragments still up. |
| Database (`/database`) | Search and sort the whole catalogue. Dossier per object; compare several side by side. |
| Analytics (`/analytics`) | Population since 1957, by altitude, inclination, owner and re-entry. Two labelled hypothetical extrapolations to 2035. |
| Stories (`/stories`) | Eight guided tours that move the camera, clock and filters, with optional narration. |
| Regimes, Constellations | LEO, MEO, GEO, HEO, sun-synchronous and polar orbits; Starlink, OneWeb, GPS, Galileo and others. |
| Close approaches (`/conjunctions`) | CelesTrak SOCRATES predictions, replayed at the moment of closest approach. |
| Launch archive (`/launches`) | Every launch by year, plus ten milestone launches and what's still in orbit from each. |
| Simulation lab (`/lab`) | Design a hypothetical orbit and watch it fly. Marked as hypothetical throughout. |
| Orbit challenge (`/challenge`) | A short quiz whose answers are computed from the live catalogue. |
| Control room (`/control`) | A wall display: counts, the next 24 hours of events, a tour of notable objects. |
| Data and methods (`/about`) | Sources, freshness, accuracy, what is exaggerated for visibility, licences. |

## Run it

```bash
npm install
npm run data   # fetch CelesTrak elements, SATCAT and SOCRATES into public/data (takes a few minutes)
npm run dev
```

`public/data` is committed, so `npm run data` is only needed to refresh the snapshot. The script caches raw downloads in `data/raw` for two hours, as CelesTrak asks. In the browser, `/api/elements` merges fresher elements over the snapshot.

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Data and honesty

- Positions are SGP4 predictions from public general-perturbations elements, not telemetry. Errors grow from about a kilometre at epoch to tens of kilometres after a week or two. Each object shows how old its elements are.
- About 2,900 objects the SATCAT lists in orbit aren't drawn: roughly 960 have no public elements (mostly classified payloads), and the rest have no current elements on CelesTrak (almost all old debris).
- Satellites are drawn far larger than they are, and the ISS model is enlarged. The About page says by how much.
- Anything simulated (moved clock) is labelled in amber; anything hypothetical (lab orbits, extrapolations) in violet.

## Stack

Next.js 16, React 19, TypeScript, three.js with React Three Fiber and drei, satellite.js (SGP4), zustand, d3-scale and d3-shape, Tailwind CSS 4.

## Credits

Orbital elements, SATCAT and SOCRATES from [CelesTrak](https://celestrak.org). City data from [GeoNames](https://www.geonames.org) (CC BY 4.0). Earth imagery from NASA Blue Marble and [Solar System Scope](https://www.solarsystemscope.com/textures/) (CC BY 4.0).
