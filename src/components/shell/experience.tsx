"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { loadCatalog, type Catalog } from "@/lib/catalog/catalog";
import { engine } from "@/lib/orbit/engine";
import { initClock, loadPrefs, useStore } from "@/state/store";
import { sound } from "@/lib/sound";
import { TopBar } from "./top-bar";
import { TimeBar } from "./time-bar";
import { ShareSync } from "./share-sync";
import { ObjectPanel } from "@/components/panels/object-panel";

const GlobeCanvas = dynamic(() => import("@/components/globe/globe-canvas").then((m) => m.GlobeCanvas), { ssr: false });

let webgl2: boolean | null = null;
function hasWebGL2() {
  if (webgl2 === null) {
    try {
      webgl2 = !!document.createElement("canvas").getContext("webgl2");
    } catch {
      webgl2 = false;
    }
  }
  return webgl2;
}
const noop = () => () => {};

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches || document.documentElement.dataset.motion === "reduce");
    update();
    mq.addEventListener("change", update);
    const obs = new MutationObserver(update);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
    return () => {
      mq.removeEventListener("change", update);
      obs.disconnect();
    };
  }, []);
  return reduced;
}

/** Routes that are documents over a dimmed globe rather than globe tools. */
const READING = ["/about", "/database", "/launches"];
const NO_TIMEBAR = ["/about", "/control", "/analytics", "/launches", "/database"];
const NO_OBJECT_PANEL = ["/control", "/about", "/database", "/launches"];

export function Experience({ children }: { children: React.ReactNode }) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const webgl = useSyncExternalStore(noop, hasWebGL2, () => null);
  const reduced = useReducedMotion();
  const path = usePathname();

  // The intro is for people who land on the globe. Anyone who arrived on another page
  // has already been introduced; don't make them sit through it on their way back.
  useEffect(() => {
    if (path !== "/") {
      try {
        sessionStorage.setItem("orbital:intro", "1");
      } catch {}
    }
  }, [path]);

  useEffect(() => {
    initClock();
    sound.load();
    loadPrefs();
    try {
      if (localStorage.getItem("orbital:motion") === "reduce") document.documentElement.dataset.motion = "reduce";
      if (localStorage.getItem("orbital:contrast") === "high") document.documentElement.dataset.contrast = "high";
    } catch {}
    let lastLive = "";
    loadCatalog()
      .then((c) => {
        setCatalog(c);
        engine.start(c);
        // Restart the worker when fresher elements are merged.
        c.on(() => {
          const key = `${c.live.state}:${c.live.fetchedAt}`;
          if (c.live.state === "live" && (c.live.updated ?? 0) > 0 && key !== lastLive) {
            lastLive = key;
            engine.start(c);
          }
        });
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  const reading = READING.some((r) => path.startsWith(r));
  const mode = useStore((s) => s.mode);
  const intro = useStore((s) => s.introActive);
  // Clock-driven chrome renders on the client only (simulated time has no meaning on the server).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  return (
    <>
      <a href="#panels" className="skip-link">
        Skip to controls
      </a>
      {webgl === false ? (
        <div className="fixed inset-0 grid place-items-center p-8 text-center">
          <div className="panel max-w-md p-6">
            <p className="display text-sm text-amber">WebGL 2 unavailable</p>
            <p className="mt-3 text-sm text-silver">ORBITAL draws tens of thousands of orbiting objects with WebGL 2, which this browser or device does not provide. The data pages (Database, Close approaches, Launches, Analytics, About) still work.</p>
          </div>
        </div>
      ) : (
        webgl && <GlobeCanvas catalog={catalog} reduced={reduced} />
      )}
      <div className="vignette" aria-hidden="true" />
      <div className="grain" aria-hidden="true" />
      {reading && <div className="fixed inset-0 z-10 bg-space/80 backdrop-blur-sm" aria-hidden="true" />}
      {mounted && mode !== "control" && !intro && <TopBar catalog={catalog} />}
      <main id="panels" className={`pointer-events-none fixed inset-0 z-20 ${mode === "control" ? "" : "pt-14"}`}>
        {children}
      </main>
      {mounted && !intro && !NO_OBJECT_PANEL.some((r) => path.startsWith(r)) && <ObjectPanel />}
      {mounted && !intro && !NO_TIMEBAR.some((r) => path.startsWith(r)) && <TimeBar />}
      <Suspense fallback={null}>
        <ShareSync />
      </Suspense>
      {error && (
        <div role="alert" className="panel fixed bottom-24 left-1/2 z-50 -translate-x-1/2 px-4 py-3 text-sm text-red">
          Could not load the orbital catalogue: {error}
        </div>
      )}
    </>
  );
}
