// Small, soft sounds made in the browser with Web Audio: no files to load.
// On by default at a low volume, and the choice is remembered in this browser.

export type Tone = {
  wave?: OscillatorType;
  from: number; // Hz
  to?: number;
  at?: number; // seconds after the sound starts
  len: number; // seconds
  gain: number;
};

export type Hiss = {
  noise: BiquadFilterType;
  from: number;
  to?: number;
  at?: number;
  len: number;
  gain: number;
};

export type Sound =
  | "hover"
  | "pencil"
  | "deal"
  | "scan"
  | "mark"
  | "stamp"
  | "catch"
  | "crumple"
  | "throw"
  | "bin"
  | "pop"
  | "pat"
  | "meow"
  | "clink"
  | "dark"
  | "chime";

export const recipes: Record<Sound, readonly (Tone | Hiss)[]> = {
  hover: [{ from: 880, to: 990, len: 0.07, gain: 0.02 }],
  // Five back-and-forth strokes, as long as the bubble takes to fill.
  pencil: [
    { noise: "bandpass", from: 3000, to: 4200, len: 0.06, gain: 0.06 },
    {
      noise: "bandpass",
      from: 4000,
      to: 2800,
      at: 0.065,
      len: 0.06,
      gain: 0.05,
    },
    {
      noise: "bandpass",
      from: 2900,
      to: 4300,
      at: 0.13,
      len: 0.06,
      gain: 0.06,
    },
    {
      noise: "bandpass",
      from: 4100,
      to: 2900,
      at: 0.195,
      len: 0.06,
      gain: 0.05,
    },
    {
      noise: "bandpass",
      from: 3000,
      to: 3800,
      at: 0.26,
      len: 0.08,
      gain: 0.04,
    },
  ],
  deal: [{ noise: "bandpass", from: 700, to: 2600, len: 0.24, gain: 0.08 }],
  scan: [{ wave: "triangle", from: 220, to: 880, len: 1.5, gain: 0.035 }],
  mark: [
    { noise: "bandpass", from: 1800, to: 3600, len: 0.09, gain: 0.05 },
    {
      noise: "bandpass",
      from: 3200,
      to: 1500,
      at: 0.08,
      len: 0.14,
      gain: 0.07,
    },
  ],
  stamp: [
    { from: 170, to: 60, len: 0.2, gain: 0.16 },
    { noise: "lowpass", from: 700, len: 0.08, gain: 0.1 },
  ],
  catch: [
    { from: 520, to: 780, len: 0.1, gain: 0.06 },
    { from: 780, to: 1040, at: 0.09, len: 0.13, gain: 0.05 },
  ],
  crumple: [
    { noise: "bandpass", from: 1800, len: 0.05, gain: 0.09 },
    { noise: "highpass", from: 3000, at: 0.05, len: 0.04, gain: 0.05 },
    { noise: "bandpass", from: 1100, at: 0.1, len: 0.06, gain: 0.08 },
  ],
  throw: [{ noise: "lowpass", from: 500, to: 2600, len: 0.32, gain: 0.08 }],
  bin: [
    { from: 190, to: 90, len: 0.14, gain: 0.12 },
    { noise: "bandpass", from: 1400, at: 0.02, len: 0.1, gain: 0.07 },
    { from: 660, at: 0.3, len: 0.18, gain: 0.04 },
    { from: 880, at: 0.42, len: 0.28, gain: 0.04 },
  ],
  pop: [{ from: 420, to: 900, len: 0.08, gain: 0.06 }],
  pat: [{ from: 240, to: 140, len: 0.07, gain: 0.07 }],
  meow: [
    { wave: "triangle", from: 560, to: 820, len: 0.16, gain: 0.05 },
    { wave: "triangle", from: 820, to: 520, at: 0.15, len: 0.26, gain: 0.05 },
  ],
  clink: [
    { from: 2093, len: 0.2, gain: 0.035 },
    { from: 2794, at: 0.06, len: 0.3, gain: 0.025 },
  ],
  dark: [{ wave: "triangle", from: 320, to: 60, len: 0.55, gain: 0.09 }],
  chime: [
    { from: 523, len: 0.5, gain: 0.045 },
    { from: 659, at: 0.1, len: 0.5, gain: 0.045 },
    { from: 784, at: 0.2, len: 0.5, gain: 0.045 },
    { from: 1047, at: 0.3, len: 0.7, gain: 0.04 },
  ],
};

const KEY = "cmat-sound";
const watchers = new Set<() => void>();
let choice: boolean | null = null;

export function soundOn(): boolean {
  if (choice === null) {
    try {
      choice = window.localStorage.getItem(KEY) !== "off";
    } catch {
      choice = true;
    }
  }
  return choice;
}

export function setSound(on: boolean) {
  choice = on;
  try {
    window.localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // Storage is blocked: the choice lasts until the tab closes.
  }
  watchers.forEach((notify) => notify());
}

export function watchSound(notify: () => void) {
  // Muted or unmuted in another tab: read the choice again.
  function onStorage() {
    choice = null;
    notify();
  }
  watchers.add(notify);
  window.addEventListener("storage", onStorage);
  return () => {
    watchers.delete(notify);
    window.removeEventListener("storage", onStorage);
  };
}

let context: AudioContext | null = null;
let hiss: AudioBuffer | null = null;

// Browsers only allow sound once the visitor has clicked or pressed something,
// so hovering before that stays silent.
function audio(): AudioContext | null {
  if (!context) {
    if (navigator.userActivation?.hasBeenActive === false) return null;
    context = new AudioContext();
  }
  if (context.state === "suspended") void context.resume();
  return context;
}

function noiseBuffer(ctx: AudioContext): AudioBuffer {
  if (!hiss) {
    hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return hiss;
}

export function playSound(name: Sound) {
  if (typeof window === "undefined" || !soundOn()) return;
  try {
    const ctx = audio();
    if (!ctx) return;
    for (const part of recipes[name]) {
      const start = ctx.currentTime + (part.at ?? 0);
      const end = start + part.len;
      const volume = ctx.createGain();
      volume.gain.setValueAtTime(0.0001, start);
      volume.gain.exponentialRampToValueAtTime(part.gain, start + 0.012);
      volume.gain.exponentialRampToValueAtTime(0.0001, end);
      volume.connect(ctx.destination);

      let source: AudioScheduledSourceNode;
      let pitch: AudioParam;
      if ("noise" in part) {
        const buffer = ctx.createBufferSource();
        buffer.buffer = noiseBuffer(ctx);
        const filter = ctx.createBiquadFilter();
        filter.type = part.noise;
        buffer.connect(filter).connect(volume);
        source = buffer;
        pitch = filter.frequency;
      } else {
        const tone = ctx.createOscillator();
        tone.type = part.wave ?? "sine";
        tone.connect(volume);
        source = tone;
        pitch = tone.frequency;
      }
      pitch.setValueAtTime(part.from, start);
      if (part.to) pitch.exponentialRampToValueAtTime(part.to, end);
      source.start(start);
      source.stop(end + 0.02);
    }
  } catch {
    // No sound is never worth an error on the page.
  }
}
