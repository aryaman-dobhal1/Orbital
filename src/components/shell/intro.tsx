"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import * as THREE from "three";
import { cameraRef } from "@/components/globe/camera-rig";
import { cinematic, sunDirection } from "@/components/globe/shared";
import { useCatalog } from "@/lib/hooks/use-orbital";
import { select, useStore } from "@/state/store";
import { REGIMES } from "@/lib/catalog/catalog";
import { fmtNum } from "@/lib/format";
import { sound } from "@/lib/sound";
import { useReducedMotion } from "./experience";

const CAPTIONS = [
  { key: "signal", at: 0.2, until: 2.6 },
  { key: "earth", at: 3.0, until: 6.3 },
  { key: "LEO", at: 6.6, until: 8.6 },
  { key: "MEO", at: 8.8, until: 10.4 },
  { key: "GEO", at: 10.6, until: 12.6 },
] as const;

/** Cinematic opening: signal, Earth, the orbital population layer by layer, then the command title. */
export function Intro({ onDone }: { onDone: () => void }) {
  const cat = useCatalog();
  const reduced = useReducedMotion();
  const router = useRouter();
  const [caption, setCaption] = useState<string | null>(null);
  const [title, setTitle] = useState(false);
  const [black, setBlack] = useState(1);
  const tl = useRef<gsap.core.Timeline | null>(null);
  const started = useRef(false);

  const counts = useMemo(() => {
    const r = [0, 0, 0, 0, 0];
    if (cat) for (let i = 0; i < cat.n; i++) r[cat.regime[i]]++;
    return Object.fromEntries(REGIMES.map((k, i) => [k, r[i]])) as Record<string, number>;
  }, [cat]);

  useEffect(() => {
    if (started.current || !cat) return;
    started.current = true;
    const c = cameraRef.current;
    const finish = () => {
      cinematic.exposure = 1;
      cinematic.reveal = 1;
      cinematic.rings = 1;
      setBlack(0);
      setCaption(null);
      setTitle(true);
    };
    if (reduced || !c) {
      cinematic.cameraLocked = false;
      finish();
      return;
    }
    cinematic.cameraLocked = true;
    cinematic.exposure = 0;
    cinematic.reveal = 0;
    // Frame the planet three-quarters lit, the terminator and city lights on one side.
    const sun = sunDirection.clone();
    const side = new THREE.Vector3(0, 1, 0).cross(sun).normalize();
    const dir = sun.clone().multiplyScalar(0.62).addScaledVector(side, 0.74).add(new THREE.Vector3(0, 0.28, 0)).normalize();
    const cam = { d: 17, yaw: -0.5, lift: 0.0 };
    const apply = () => {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), cam.yaw);
      const p = dir.clone().applyQuaternion(q);
      p.y += cam.lift;
      p.normalize().multiplyScalar(cam.d);
      void c.setLookAt(p.x, p.y, p.z, 0, 0, 0, false);
    };
    apply();
    const t = gsap.timeline({ onUpdate: apply, onComplete: () => (cinematic.cameraLocked = false) });
    tl.current = t;
    const blackObj = { v: 1 };
    t.to(blackObj, { v: 0, duration: 2.4, ease: "power1.inOut", onUpdate: () => setBlack(blackObj.v) }, 0.4);
    t.to(cinematic, { exposure: 0.12, duration: 2.2, ease: "power1.in" }, 0.2);
    t.to(cinematic, { exposure: 1, duration: 3.4, ease: "power2.inOut" }, 2.6);
    t.to(cam, { d: 6.2, yaw: 0, duration: 4.2, ease: "power2.inOut" }, 2.4);
    // Orbital reveal: LEO, then MEO, then GEO and beyond.
    t.to(cinematic, { reveal: 1 / 3, duration: 2.0, ease: "power1.inOut" }, 6.6);
    t.to(cinematic, { reveal: 2 / 3, duration: 1.6, ease: "power1.inOut" }, 8.8);
    t.to(cam, { d: 21, lift: 0.35, yaw: 0.35, duration: 3.6, ease: "power2.inOut" }, 8.4);
    t.to(cinematic, { reveal: 1, duration: 1.8, ease: "power1.inOut" }, 10.6);
    t.to(cam, { d: 4.6, lift: 0.12, yaw: 0.55, duration: 3.2, ease: "power3.inOut" }, 12.4);
    t.call(() => setTitle(true), [], 13.6);
    for (const cp of CAPTIONS) {
      t.call(() => setCaption(cp.key), [], cp.at);
      t.call(() => setCaption((k) => (k === cp.key ? null : k)), [], cp.until);
    }
    t.call(() => sound.whoosh(2.4), [], 2.4);
    t.call(() => sound.chirp(), [], 6.6);
    t.call(() => sound.chirp(), [], 8.8);
    t.call(() => sound.chirp(), [], 10.6);
    return () => {
      t.kill();
      cinematic.cameraLocked = false;
    };
  }, [cat, reduced]);

  const skip = () => {
    tl.current?.kill();
    cinematic.cameraLocked = false;
    cinematic.exposure = 1;
    cinematic.reveal = 1;
    cinematic.rings = 1;
    onDone();
  };

  const enter = (to?: string) => {
    sound.whoosh(1.4);
    skip();
    if (to === "/iss") {
      select(25544, { follow: "chase" });
    }
    if (to) router.push(to);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && skip();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const capText: Record<string, { k: string; t: string; s: string }> = {
    signal: { k: "Public orbital data from CelesTrak", t: "Reading the catalogue", s: "Every position is computed in your browser with the SGP4 model." },
    earth: { k: "Earth, as lit right now", t: "6,371 km", s: "The Sun is where it really is at this moment; cities glow on the night side." },
    LEO: { k: "Low Earth orbit, below 2,000 km", t: fmtNum(counts.LEO ?? 0), s: "The space station, Starlink, Earth-imaging satellites and most of the debris." },
    MEO: { k: "Medium Earth orbit", t: fmtNum(counts.MEO ?? 0), s: "Around 20,000 km: GPS, Galileo, GLONASS and BeiDou." },
    GEO: { k: "Geosynchronous orbit, 35,786 km", t: fmtNum(counts.GEO ?? 0), s: "One lap per day, so each appears to hang still over the equator." },
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-[45]">
      <div className="absolute inset-0 bg-space" style={{ opacity: black }} />
      {caption && (
        <div key={caption} className="rise absolute bottom-[22%] left-1/2 w-[min(36rem,90vw)] -translate-x-1/2 text-center">
          <p className="text-[13px] text-silver">{capText[caption].k}</p>
          <p className="display num mt-1 text-[2.75rem] font-[250] leading-none text-white sm:text-6xl">{capText[caption].t}</p>
          <p className="mx-auto mt-3 max-w-sm text-[13.5px] leading-relaxed text-silver">{capText[caption].s}</p>
        </div>
      )}
      {title && (
        <div className="absolute inset-0 flex items-center justify-center px-6" style={{ background: "radial-gradient(ellipse 44rem 24rem at 50% 50%, rgb(3 5 10 / 0.78), rgb(3 5 10 / 0.3) 70%, rgb(3 5 10 / 0.55))" }}>
          <div className="rise pointer-events-auto max-w-2xl text-center">
            <h1 className="display text-[3.5rem] font-[200] leading-none text-white sm:text-[6.5rem]" style={{ fontStretch: "125%", letterSpacing: "-0.02em" }}>
              Orbital
            </h1>
            <p className="mt-5 text-[17px] text-white/90 sm:text-[19px]">Above us, an entire world is in motion.</p>
            <p className="mx-auto mt-2 max-w-md text-[14px] leading-relaxed text-silver">
              <span className="num text-white">{fmtNum(cat?.n ?? 0)}</span> satellites, spent rockets and fragments, each placed where public tracking data says it is.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-2">
              <button type="button" className="btn btn-solid !rounded-full !px-5 !py-2.5 !text-[13.5px]" onClick={() => enter()}>
                Explore the sky
              </button>
              <button type="button" className="btn !rounded-full !px-5 !py-2.5 !text-[13.5px]" onClick={() => enter("/iss")}>
                Follow the ISS
              </button>
              <button type="button" className="btn !rounded-full !px-5 !py-2.5 !text-[13.5px]" onClick={() => enter("/control")}>
                Open the control room
              </button>
            </div>
            <p className="mx-auto mt-7 max-w-md text-[12px] leading-relaxed text-dim">Markers are enlarged so you can see them. Altitudes and orbits are to scale. Positions are predictions from public elements, not radar fixes.</p>
          </div>
        </div>
      )}
      {!title && (
        <button type="button" className="btn btn-ghost btn-sm pointer-events-auto absolute bottom-6 right-6 !rounded-full text-silver" onClick={skip}>
          Skip intro
        </button>
      )}
      {!cat && <p className="blink absolute bottom-6 left-1/2 -translate-x-1/2 text-[12.5px] text-silver">Loading the catalogue…</p>}
    </div>
  );
}

export function useIntro() {
  // null until the first effect decides, so the explore panels don't flash before the intro.
  const [show, setShow] = useState<boolean | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const seen = sessionStorage.getItem("orbital:intro") === "1";
    const play = params.has("intro") || (!seen && !params.has("sat") && !params.has("cam"));
    if (!play) useStore.setState({ introDone: true });
    setShow(play);
  }, []);
  const done = () => {
    sessionStorage.setItem("orbital:intro", "1");
    setShow(false);
    useStore.setState({ introDone: true });
  };
  return { show, done };
}
