"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { catalogRef, loadCatalog, type Catalog } from "@/lib/catalog/catalog";
import { simNow, useStore, isLive } from "@/state/store";
import { selectedState } from "@/components/globe/shared";
import type { State } from "@/lib/orbit/sgp4";

/** The shared catalogue; re-renders when live elements are merged. */
export function useCatalog(): Catalog | null {
  const [cat, setCat] = useState<Catalog | null>(catalogRef.current);
  useEffect(() => {
    if (!cat) loadCatalog().then(setCat, () => {});
  }, [cat]);
  useSyncExternalStore(
    (cb) => (cat ? cat.on(cb) : () => {}),
    () => cat?.version ?? -1,
    () => -1,
  );
  return cat;
}

/** Re-renders `hz` times a second with the simulated time. */
export function useSimTime(hz = 4) {
  const [t, setT] = useState(() => simNow());
  const sim = useStore((s) => s.sim);
  useEffect(() => {
    setT(simNow(sim));
    const id = setInterval(() => setT(simNow()), 1000 / hz);
    return () => clearInterval(id);
  }, [hz, sim]);
  return t;
}

export function useLive(hz = 2) {
  useSimTime(hz);
  return isLive();
}

/** The selected object's SGP4 state, sampled from the render loop `hz` times a second. */
export function useSelectedState(hz = 5): State | null {
  const [s, setS] = useState<State | null>(selectedState.current);
  useEffect(() => {
    const id = setInterval(() => setS(selectedState.current ? { ...selectedState.current } : null), 1000 / hz);
    return () => clearInterval(id);
  }, [hz]);
  return s;
}

/** Real wall-clock time, for UTC displays and countdowns. */
export function useNow(hz = 1) {
  // Starts at 0 so the server render and the first client render agree.
  const [t, setT] = useState(0);
  useEffect(() => {
    setT(Date.now());
    const id = setInterval(() => setT(Date.now()), 1000 / hz);
    return () => clearInterval(id);
  }, [hz]);
  return t;
}

export function useMediaQuery(q: string) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(q);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(q).matches,
    () => false,
  );
}
