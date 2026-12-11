@AGENTS.md

# Orbital: working rules

Read IMPLEMENTATION.md first: architecture, data pipeline and known limits.

## Data honesty (non-negotiable)

- Never invent facts, numbers, mission descriptions or sources. Compute from the catalogue, or quote a source you have checked, and link it.
- Before adding an external link, check it returns the page it claims to (many NSSDCA links now serve an error page).
- Label predictions as predictions (SGP4 from public elements), state element age, and say when something is drawn larger than life.
- After changing the data pipeline, re-check any copy that quotes catalogue numbers (database intro, analytics notes, stories).

## Visual language

- Quiet instrument look. Archivo, sentence case, no all-caps labels, no letter-spacing, no glows.
- Colour carries meaning, so use it only for that: blue means selected, amber means simulated time (clock moved off now), red means debris, violet means hypothetical. Neutral text and dots for everything else.
- Panels over the globe use `Dock` / `Block` / `Note` from `src/components/pages/dock.tsx`; reading pages use `Sheet` and `PageHead`.
- Anything anchored to the bottom of the screen uses `var(--tb)` (time bar height). Bottom panels on phones get `data-occlude="bottom"` so the globe recentres above them.

## Conventions

- Import satellite.js only via `@/lib/orbit/satellite`, never `"satellite.js"` (its WASM re-export hangs `next build`). Keep the package pinned; check the shim's paths when upgrading.
- Scene frame: TEME (x, y, z) km → scene (x, z, −y) / 6371. The Earth group rotates by GMST.
- Camera fov is 36°. A camera distance D shows about D·tan 18° Earth radii of half-height: GEO needs ~26, MEO ~14, LEO ~3–4.5.
- Each route calls `useRouteMode(...)`; don't leave filters, highlights or layers set on leave.
- To carry a highlight to another route, call `handoff.highlight(...)` before `router.push`.

## Checks

`npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. Then look at the page in a browser at desktop and phone widths; the validator for chart colours is not a substitute for looking.

## Git

Commit only when asked, as Aryaman Dobhal. No AI co-author or attribution lines. The user pushes.
