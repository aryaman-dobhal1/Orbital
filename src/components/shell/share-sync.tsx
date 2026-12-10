"use client";

import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { clock, fly, select, useStore, simNow, type FollowMode } from "@/state/store";
import { catalogRef, loadCatalog } from "@/lib/catalog/catalog";
import { cameraRef } from "@/components/globe/camera-rig";

/**
 * Applies share links once on load:
 *   ?sat=<NORAD id>   select an object      &follow=free|chase|nadir|horizon
 *   ?t=<ISO or ms>    simulated time        &rate=<speed>
 *   ?cam=x,y,z        camera position (looking at the Earth's centre)
 */
export function ShareSync() {
  const params = useSearchParams();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    const t = params.get("t");
    if (t) {
      const ms = /^\d+$/.test(t) ? Number(t) : Date.parse(t);
      if (Number.isFinite(ms)) clock.jump(ms);
    }
    const rate = Number(params.get("rate"));
    if (rate && Number.isFinite(rate)) clock.setRate(rate);
    const sat = Number(params.get("sat"));
    const follow = params.get("follow") as FollowMode | null;
    const cam = params.get("cam")?.split(",").map(Number);
    if (sat) {
      loadCatalog().then((c) => {
        if (c.indexOf(sat) < 0) return;
        useStore.setState({ introDone: true });
        select(sat, { fly: !follow && !cam, follow: follow && ["free", "chase", "nadir", "horizon"].includes(follow) ? follow : null });
      });
    }
    if (cam && cam.length === 3 && cam.every(Number.isFinite)) {
      useStore.setState({ introDone: true });
      setTimeout(() => fly({ kind: "view", position: [cam[0], cam[1], cam[2]], target: [0, 0, 0] }), 300);
    }
  }, [params]);
  return null;
}

/** A link to the current object, time and camera. */
export function shareUrl(opts: { includeTime?: boolean } = {}) {
  const st = useStore.getState();
  const u = new URL(window.location.origin + window.location.pathname);
  if (st.selected !== null && catalogRef.current?.indexOf(st.selected) !== -1) u.searchParams.set("sat", String(st.selected));
  if (st.follow) u.searchParams.set("follow", st.follow);
  if (opts.includeTime !== false) u.searchParams.set("t", new Date(Math.round(simNow())).toISOString());
  if (st.sim.rate !== 1) u.searchParams.set("rate", String(st.sim.rate));
  const c = cameraRef.current;
  if (c && !st.follow) {
    const p = c.camera.position;
    u.searchParams.set("cam", [p.x, p.y, p.z].map((v) => v.toFixed(3)).join(","));
  }
  return u.toString();
}
