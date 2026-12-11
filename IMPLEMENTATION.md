# Implementation notes

How Orbital is put together, what was built in which phase, and what is known to be missing or rough.

## Architecture

```
scripts/data/build-snapshot.ts   CelesTrak GP + SATCAT + SOCRATES + GeoNames → public/data/*.json
src/app/api/elements             fresher GP elements (2 h cache), merged over the snapshot in the browser
src/app/api/conjunctions         SOCRATES, live (8 h cache), falls back to public/data/conjunctions.json
src/lib/catalog                  Catalog class (columnar), schema, stats, CSV
src/lib/orbit                    SGP4 wrapper, frames, Kepler packing, passes, lab orbits, worker engine
src/lib/orbit/satellite.ts       the only import of satellite.js (plain JS modules, not the package root)
src/state/store.ts               zustand store: clock, selection, filters, highlight, layers, flights
src/components/globe             R3F scene: Earth, population points, rings, tracks, overlays, camera
src/components/pages             one component per route, mostly a Dock over the globe
src/components/shell             top bar, time bar, intro, settings, route-mode hook
```

### Positions

- A worker runs SGP4 for every object at a reference time (about every second of simulated time) and packs each state as two-body elements (`kepler.ts`, 9 floats). The vertex shader solves Kepler's equation from that reference, so 32,000 points move smoothly at 60 fps without per-frame SGP4.
- The selected object gets exact SGP4 every frame (`selectedState`), so its readouts and the model on the globe are not two-body approximations.
- Scene frame: TEME (x, y, z) km → scene (x, z, −y) / 6371. The Earth group rotates by GMST, so ground-fixed things (observer, cities, ground tracks) live inside it.

### State and routes

- `useRouteMode(mode, setup)` puts the globe into a route's state and restores the defaults on leave (filters, highlight, layers, encounter, pass, lab), so one page's view never leaks into the next.
- Route cleanups and the next route's setup can run in either order. `handoff.highlight()` sets a highlight before `router.push` and asks cleanups to leave it alone for 3 s (used by the launch archive's "Show on globe").
- The time bar publishes its height as `--tb`. Docks and the object panel use it to sit clear of the bar at any width. On narrow screens `ViewOffset` shifts and widens the projection so the Earth centres in the space above the bottom panels.

### Data build

`npm run data` queries CelesTrak GP by group (active, DEB, R/B, GEO protected zone) and then by launch year (1958 to now). The named queries miss retired payloads outside GEO, such as FENGYUN 1A; the per-year queries cover everything CelesTrak publishes. Downloads are cached in `data/raw` for two hours. If CelesTrak refuses a repeat download (HTTP 403), the script uses the older copy and records its real fetch time.

## Data honesty rules

These rules apply to every page and every future change:

1. Never invent a fact, number or description. Mission text exists only for a short list of notable objects (`src/lib/content/objects.ts`), each with a linked source. Everything else shows catalogue fields.
2. Label limits where the number appears: element age, "SGP4 estimate", "predicted", "tracked objects ≥ ~10 cm".
3. Label visual exaggeration: point sizes and the ISS model are not to scale.
4. Keep simulation separate from live: amber marks a moved clock; violet marks hypothetical orbits and extrapolations.
5. Facts on pages (Fengyun-1C, Iridium–Cosmos, Cosmos 1408, ISS dimensions, milestones) were checked against NASA pages, which are linked next to them. Many NSSDCA catalogue links return an error page today, so CelesTrak SATCAT links are used instead.

## Phases

1. Data pipeline, catalogue, SGP4 worker, globe with the full population, time machine, selection and trajectories.
2. Explore panel, object panel, camera modes, ground tracks, proximity, share links, favourites, observer, object of the day, sound.
3. Restyle to a quiet instrument look (Archivo, sentence case, colour reserved for meaning) after feedback that the first version looked gimmicky.
4. Every route: ISS, passes, debris, regimes, constellations, lab, database, conjunctions, launches, analytics, stories, control room, about, challenge.
5. Verification pass: each route checked in a browser at desktop and phone widths; layout, colour-role and copy fixes; the catalogue gap closed (29,908 → 32,465 objects).

## Build notes

- Import satellite.js only through `src/lib/orbit/satellite.ts`. The package root re-exports a pthreads WebAssembly build with `node:` imports; bundling it made `next build` hang indefinitely with no output (and makes webpack fail). The shim imports the plain JavaScript modules by path, so satellite.js is pinned to an exact version.
- Archivo is self-hosted (`src/app/fonts`, OFL), so the build never downloads fonts.
- Tailwind scans only `src/` (`@import "tailwindcss" source("../")`), not the megabytes of JSON in `public/data`.

## Known limits and rough edges

- Startup takes a few seconds on a real GPU; the worker restarts when live elements arrive and merge. In headless software rendering it can take 20–30 s.
- drei's `Html` labels log "Attempted to synchronously unmount a root" in development. Harmless, but noisy.
- About 1,990 on-orbit objects have no current elements on CelesTrak and aren't drawn. The database page states the count.
- Pass predictions use SGP4 and a geometric visibility test (object sunlit, observer in civil twilight or darker); they don't model brightness, weather or terrain.
- SOCRATES probabilities are maximum probabilities and are labelled as such.
- `react-hooks/set-state-in-effect` and `react-hooks/purity` are warnings, not errors: the project doesn't use the React Compiler, and the flagged code reads the clock during render or syncs browser-only state after hydration.
- Unit tests cover the orbit maths (`src/lib/orbit/orbit.test.ts`); pages are verified by hand in a browser.
