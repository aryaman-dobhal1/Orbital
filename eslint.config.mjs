import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // react-three-fiber mutates three.js objects (uniforms, materials) every frame by design.
    files: ["src/components/globe/**"],
    rules: { "react-hooks/immutability": "off" },
  },
  {
    // These two rules exist for the React Compiler, which this project doesn't use. The flagged
    // code reads the clock during render (sim time is the point of the app) or syncs browser-only
    // state (localStorage, geolocation) after hydration. Kept visible as warnings.
    rules: { "react-hooks/set-state-in-effect": "warn", "react-hooks/purity": "warn" },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "test-results/**", "playwright-report/**", "data/**"]),
]);
