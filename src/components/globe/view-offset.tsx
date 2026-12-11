"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type * as THREE from "three";

/**
 * On narrow screens the page panels sit over the bottom of the globe. Shift the projection so
 * the Earth is centred in the space left between the top bar and the highest bottom panel.
 * Panels opt in with `data-occlude="bottom"`. Picking and labels follow, since the offset lives
 * in the projection matrix.
 */
const BASE_FOV = 36;
const DEG = Math.PI / 180;

export function ViewOffset() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const target = useRef(0);
  const current = useRef(0);
  const zoomTarget = useRef(1);
  const zoom = useRef(1);

  useEffect(() => {
    const measure = () => {
      if (window.innerWidth >= 640) {
        target.current = 0;
        zoomTarget.current = 1;
        return;
      }
      let top = window.innerHeight;
      for (const el of document.querySelectorAll<HTMLElement>('[data-occlude="bottom"]')) {
        const r = el.getBoundingClientRect();
        if (r.height > 0 && r.top < top) top = r.top;
      }
      const header = 56;
      const free = Math.max(0, top - header);
      // Positive y moves the view window down, which lifts the scene on screen.
      const fits = free > 120;
      target.current = fits ? window.innerHeight / 2 - (header + free / 2) : 0;
      // Shrink the scene to the free height, so what framed the full screen frames the gap.
      zoomTarget.current = fits ? Math.min(1, Math.max(0.5, (free / window.innerHeight) * 1.2)) : 1;
    };
    measure();
    const id = window.setInterval(measure, 400);
    window.addEventListener("resize", measure);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("resize", measure);
    };
  }, []);

  const applied = useRef("");
  useFrame((_, dt) => {
    const gap = target.current - current.current;
    current.current = Math.abs(gap) < 0.5 ? target.current : current.current + gap * Math.min(1, dt * 6);
    const zg = zoomTarget.current - zoom.current;
    zoom.current = Math.abs(zg) < 0.002 ? zoomTarget.current : zoom.current + zg * Math.min(1, dt * 6);
    const y = Math.round(current.current * 2) / 2;
    const z = Math.round(zoom.current * 1000) / 1000;
    const key = `${size.width}x${size.height}@${y}x${z}`;
    if (key === applied.current) return;
    applied.current = key;
    // camera-controls owns camera.zoom, so widen the field of view instead.
    camera.fov = (2 * Math.atan(Math.tan((BASE_FOV / 2) * DEG) / z)) / DEG;
    if (y === 0) {
      camera.clearViewOffset();
      camera.updateProjectionMatrix();
    } else camera.setViewOffset(size.width, size.height, 0, y, size.width, size.height);
  });

  useEffect(
    () => () => {
      camera.fov = BASE_FOV;
      camera.clearViewOffset();
    },
    [camera],
  );
  return null;
}
