"use client";

import { useEffect } from "react";
import { DEFAULT_FILTERS, DEFAULT_LAYERS, handoff, useStore } from "@/state/store";

type Mode = "explore" | "debris" | "control" | "story";

/**
 * Sets the globe up for a route and restores the defaults when leaving it, so modes don't leak:
 * the debris view's filters, a story's highlight or the control room's layout.
 */
export function useRouteMode(mode: Mode, setup?: () => void) {
  useEffect(() => {
    useStore.setState({ mode, ...(mode !== "explore" ? { introDone: true } : {}) });
    setup?.();
    return () => {
      const keep = performance.now() < handoff.keepUntil;
      useStore.setState({ mode: "explore", filters: DEFAULT_FILTERS, ...(keep ? {} : { highlight: null }), layers: { ...useStore.getState().layers, shells: false, orbits: DEFAULT_LAYERS.orbits }, encounter: null, pass: null, lab: null });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);
}
