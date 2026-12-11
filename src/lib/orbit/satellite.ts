// satellite.js, without its WebAssembly build. The package root also re-exports `./wasm`, a
// pthreads WASM runtime with `node:` imports that the app never uses and that stalls
// `next build` (and breaks webpack). The package's exports map only exposes the root, so the
// plain JavaScript modules are imported by path. Keep the version pinned in package.json.
export { json2satrec, twoline2satrec } from "../../../node_modules/satellite.js/dist/io.js";
export { propagate, gstime } from "../../../node_modules/satellite.js/dist/propagation.js";
export { eciToGeodetic, eciToEcf, ecfToLookAngles } from "../../../node_modules/satellite.js/dist/transforms.js";
export { jday } from "../../../node_modules/satellite.js/dist/ext.js";
export { sunPos } from "../../../node_modules/satellite.js/dist/sun.js";
export type { SatRec } from "../../../node_modules/satellite.js/dist/propagation/SatRec.js";
