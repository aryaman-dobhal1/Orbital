"use client";

// Every sound here is synthesised with the Web Audio API: an artistic soundscape, not a recording.
// Space is silent; nothing here is "the sound" of a satellite, and the UI says so. The radio-style
// chirps borrow the feel of telemetry downlinks without sonifying any real signal. Nothing plays
// until the visitor turns sound on.

export type SoundSettings = { enabled: boolean; master: number; ambient: number; ui: number };
const KEY = "orbital:sound";
const DEFAULTS: SoundSettings = { enabled: false, master: 0.7, ambient: 0.6, ui: 0.6 };

type Listener = (s: SoundSettings) => void;

class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private ambientBus: GainNode | null = null;
  private uiBus: GainNode | null = null;
  private ambientNodes: AudioScheduledSourceNode[] = [];
  private noise: AudioBuffer | null = null;
  private listeners = new Set<Listener>();
  settings: SoundSettings = DEFAULTS;

  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) this.settings = { ...DEFAULTS, ...JSON.parse(raw), enabled: false };
    } catch {}
    // Sound always starts off: it needs a click, and should be a choice each visit.
    this.emit();
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  private emit() {
    for (const fn of this.listeners) fn(this.settings);
    try {
      localStorage.setItem(KEY, JSON.stringify(this.settings));
    } catch {}
  }

  /** Must be called from a user gesture. */
  async setEnabled(on: boolean) {
    this.settings = { ...this.settings, enabled: on };
    if (on) {
      this.ensure();
      await this.ctx?.resume();
      this.startAmbient();
    } else {
      this.stopAmbient();
      await this.ctx?.suspend();
    }
    this.applyVolumes();
    this.emit();
  }

  setVolume(k: "master" | "ambient" | "ui", v: number) {
    this.settings = { ...this.settings, [k]: v };
    this.applyVolumes();
    this.emit();
  }

  private ensure() {
    if (this.ctx) return;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.ambientBus = this.ctx.createGain();
    this.uiBus = this.ctx.createGain();
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    this.ambientBus.connect(this.master);
    this.uiBus.connect(this.master);
    this.master.connect(comp).connect(this.ctx.destination);
    // Two seconds of brown noise, reused by the ambient bed and transitions.
    const len = this.ctx.sampleRate * 2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      d[i] = last * 3.5;
    }
    this.applyVolumes();
  }

  private applyVolumes() {
    if (!this.ctx || !this.master || !this.ambientBus || !this.uiBus) return;
    const t = this.ctx.currentTime;
    const s = this.settings;
    this.master.gain.setTargetAtTime(s.enabled ? s.master : 0, t, 0.08);
    this.ambientBus.gain.setTargetAtTime(s.ambient * 0.5, t, 0.3);
    this.uiBus.gain.setTargetAtTime(s.ui * 0.6, t, 0.05);
  }

  private startAmbient() {
    if (!this.ctx || !this.ambientBus || this.ambientNodes.length) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const bed = ctx.createGain();
    bed.gain.setValueAtTime(0, t);
    bed.gain.linearRampToValueAtTime(1, t + 4);
    bed.connect(this.ambientBus);

    // Deep drone: A1, E2 and a high, quiet fifth, slowly beating against each other.
    for (const [f, g] of [
      [55, 0.16],
      [55.4, 0.12],
      [82.4, 0.06],
      [330, 0.012],
    ] as const) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = f;
      const gain = ctx.createGain();
      gain.gain.value = g;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.05 + f / 4000;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = g * 0.35;
      lfo.connect(lfoGain).connect(gain.gain);
      o.connect(gain).connect(bed);
      o.start();
      lfo.start();
      this.ambientNodes.push(o, lfo);
    }
    // Filtered noise: a distant, moving rumble.
    if (this.noise) {
      const n = ctx.createBufferSource();
      n.buffer = this.noise;
      n.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 160;
      lp.Q.value = 0.7;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.03;
      const depth = ctx.createGain();
      depth.gain.value = 70;
      lfo.connect(depth).connect(lp.frequency);
      const g = ctx.createGain();
      g.gain.value = 0.22;
      n.connect(lp).connect(g).connect(bed);
      n.start();
      lfo.start();
      this.ambientNodes.push(n, lfo);
    }
  }

  private stopAmbient() {
    for (const n of this.ambientNodes) {
      try {
        n.stop();
      } catch {}
    }
    this.ambientNodes = [];
  }

  private blip(freqs: number[], dur: number, gain: number, type: OscillatorType = "sine") {
    if (!this.settings.enabled || !this.ctx || !this.uiBus) return;
    const t = this.ctx.currentTime;
    freqs.forEach((f, i) => {
      const o = this.ctx!.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const g = this.ctx!.createGain();
      const at = t + i * dur * 0.6;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(gain, at + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      o.connect(g).connect(this.uiBus!);
      o.start(at);
      o.stop(at + dur + 0.02);
    });
  }

  tick() {
    this.blip([2200], 0.03, 0.025);
  }
  select() {
    this.blip([660, 990], 0.09, 0.06);
  }
  toggle() {
    this.blip([520], 0.06, 0.05, "triangle");
  }

  /** A soft low thump, scaled by magnitude. Used for new live events and major playback events. */
  /** A radio-style chirp with a breath of static: selection confirmations and data arrivals. */
  chirp() {
    if (!this.settings.enabled || !this.ctx || !this.uiBus || !this.noise) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(1400, t);
    o.frequency.exponentialRampToValueAtTime(2600, t + 0.06);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.035, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(g).connect(this.uiBus);
    o.start(t);
    o.stop(t + 0.1);
    const n = this.ctx.createBufferSource();
    n.buffer = this.noise;
    const hp = this.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 2500;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.05, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    n.connect(hp).connect(ng).connect(this.uiBus);
    n.start(t, Math.random());
    n.stop(t + 0.13);
  }


  pulse(mag = 5) {
    if (!this.settings.enabled || !this.ctx || !this.uiBus) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(95, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.7);
    const g = this.ctx.createGain();
    const peak = Math.min(0.35, 0.05 + Math.max(0, mag - 4) * 0.06);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    o.connect(g).connect(this.uiBus);
    o.start(t);
    o.stop(t + 1);
  }

  /** Filtered-noise sweep for large camera moves and scene changes. */
  whoosh(dur = 1.4) {
    if (!this.settings.enabled || !this.ctx || !this.uiBus || !this.noise) return;
    const t = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noise;
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(140, t);
    bp.frequency.exponentialRampToValueAtTime(900, t + dur * 0.6);
    bp.frequency.exponentialRampToValueAtTime(200, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.18, t + dur * 0.4);
    g.gain.linearRampToValueAtTime(0, t + dur);
    n.connect(bp).connect(g).connect(this.uiBus);
    n.start(t);
    n.stop(t + dur + 0.05);
  }
}

export const sound = new SoundEngine();
