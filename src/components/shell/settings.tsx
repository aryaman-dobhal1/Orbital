"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { CATEGORIES } from "@/lib/catalog/schema";
import { setLayers, useStore } from "@/state/store";
import { sound } from "@/lib/sound";
import { useSound } from "./top-bar";
import { cn } from "@/lib/cn";

function Toggle({ label, on, onChange, note }: { label: string; on: boolean; onChange: (v: boolean) => void; note?: string }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3 py-1.5">
      <span>
        <span className="block text-[13px] text-white">{label}</span>
        {note && <span className="block text-[11px] text-dim">{note}</span>}
      </span>
      <input type="checkbox" className="mt-1 h-3.5 w-3.5 accent-cyan" checked={on} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const quality = useStore((s) => s.quality);
  const markerScale = useStore((s) => s.markerScale);
  const colors = useStore((s) => s.colors);
  const lighting = useStore((s) => s.lighting);
  const layers = useStore((s) => s.layers);
  const snd = useSound();
  const [motion, setMotion] = useState(false);
  const [contrast, setContrast] = useState(false);
  useEffect(() => {
    setMotion(document.documentElement.dataset.motion === "reduce");
    setContrast(document.documentElement.dataset.contrast === "high");
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="panel popover rise pointer-events-auto fixed right-2 top-16 z-50 max-h-[calc(100vh-5rem)] w-[min(22rem,calc(100vw-1rem))] overflow-y-auto p-4 scroll-thin" role="dialog" aria-label="Display settings">
      <div className="flex items-center justify-between">
        <p className="display text-[16px] text-white">Settings</p>
        <button type="button" className="text-silver hover:text-white" onClick={onClose} aria-label="Close settings">
          <X size={16} />
        </button>
      </div>

      <p className="mt-5 text-[12.5px] font-medium text-white/85">Lighting</p>
      <div className="mt-2 grid grid-cols-3 gap-1">
        {(
          [
            ["real", "Real Sun"],
            ["studio", "Day"],
            ["night", "Night"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" className="btn btn-sm justify-center" aria-pressed={lighting === k} onClick={() => useStore.setState({ lighting: k })}>
            {l}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] text-dim">Real Sun lights the Earth from the Sun&apos;s true direction at the simulated time; Day and Night fix the light relative to the camera.</p>

      <p className="mt-5 text-[12.5px] font-medium text-white/85">Layers</p>
      <Toggle label="Clouds" on={layers.clouds} onChange={(v) => setLayers({ clouds: v })} note="A single static cloud image (illustrative, not today's weather)." />
      <Toggle label="Latitude/longitude grid" on={layers.grid} onChange={(v) => setLayers({ grid: v })} />
      <Toggle label="Station labels" on={layers.labels} onChange={(v) => setLayers({ labels: v })} />

      <p className="mt-5 text-[12.5px] font-medium text-white/85">Performance and accessibility</p>
      <Toggle label="Lower rendering quality" on={quality === "low"} onChange={(v) => useStore.setState({ quality: v ? "low" : "high" })} note="2k textures, pixel ratio 1, no antialiasing." />
      <Toggle
        label="Reduce motion"
        on={motion}
        onChange={(v) => {
          setMotion(v);
          if (v) document.documentElement.dataset.motion = "reduce";
          else delete document.documentElement.dataset.motion;
          try {
            localStorage.setItem("orbital:motion", v ? "reduce" : "");
          } catch {}
        }}
        note="Cuts camera flights, the intro and idle drift."
      />
      <Toggle
        label="High contrast"
        on={contrast}
        onChange={(v) => {
          setContrast(v);
          if (v) document.documentElement.dataset.contrast = "high";
          else delete document.documentElement.dataset.contrast;
          try {
            localStorage.setItem("orbital:contrast", v ? "high" : "");
          } catch {}
        }}
      />
      <label className="mt-2 block">
        <span className="flex justify-between text-[13px] text-white">
          Marker size <span className="num text-silver">{markerScale.toFixed(1)}×</span>
        </span>
        <input type="range" className="slider w-full" min={0.5} max={2.5} step={0.1} value={markerScale} onChange={(e) => useStore.setState({ markerScale: Number(e.target.value) })} />
      </label>

      <p className="mt-5 text-[12.5px] font-medium text-white/85">Sound (synthesised, artistic)</p>
      <Toggle label="Sound on" on={snd.enabled} onChange={(v) => void sound.setEnabled(v)} note="Space is silent: these are designed interface sounds, not recordings." />
      {(["master", "ambient", "ui"] as const).map((k) => (
        <label key={k} className="block">
          <span className="flex justify-between text-[12px] capitalize text-silver">
            {k === "ui" ? "Interface" : k}
            <span className="num">{Math.round(snd[k] * 100)}%</span>
          </span>
          <input type="range" className="slider w-full" min={0} max={1} step={0.05} value={snd[k]} onChange={(e) => sound.setVolume(k, Number(e.target.value))} />
        </label>
      ))}

      <p className="mt-5 text-[12.5px] font-medium text-white/85">Category colours</p>
      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
        {CATEGORIES.map((c, i) => (
          <label key={c.id} className="flex items-center gap-2 text-[12px] text-silver">
            <input type="color" className="h-4 w-5 cursor-pointer border-0 bg-transparent p-0" value={colors[i]} onChange={(e) => useStore.setState((s) => ({ colors: s.colors.map((x, j) => (j === i ? e.target.value : x)) }))} aria-label={`${c.label} colour`} />
            <span className="truncate">{c.label}</span>
          </label>
        ))}
      </div>
      <button type="button" className={cn("btn btn-sm mt-3")} onClick={() => useStore.setState({ colors: CATEGORIES.map((c) => c.color) })}>
        Reset colours
      </button>
    </div>
  );
}
