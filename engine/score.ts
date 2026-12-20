// A small deterministic stereo instrument. Work in beats so drums, chord
// changes and the delay tail all follow the selected tempo.
export const scores = [
  {
    name: "Midnight drive",
    bpm: 112,
    feel: "Synth pop · pulsing bass and glass keys",
    roots: [45, 41, 48, 43],
    swing: 0,
  },
  {
    name: "After hours",
    bpm: 82,
    feel: "Lo fi · swung drums and electric piano",
    roots: [50, 43, 48, 41],
    swing: 0.13,
  },
  {
    name: "Wide horizon",
    bpm: 74,
    feel: "Cinematic · slow strings and piano",
    roots: [45, 48, 41, 43],
    swing: 0,
  },
  {
    name: "Pressure",
    bpm: 144,
    feel: "Trap · half time snare and sub bass",
    roots: [45, 45, 41, 40],
    swing: 0.03,
  },
] as const;
export const rate = 44100;
export function compose(style: number, seconds: number, bpm: number, seed: number) {
  const spec = scores[style];
  if (
    !spec ||
    !Number.isFinite(seconds) ||
    seconds < 0.25 ||
    seconds > 60 ||
    !Number.isFinite(bpm) ||
    bpm < 60 ||
    bpm > 170
  )
    throw Error("Invalid score settings");
  const n = Math.round(seconds * rate),
    left = new Float32Array(n),
    right = new Float32Array(n);
  const beat = 60 / bpm,
    tau = Math.PI * 2,
    sin = Math.sin;
  let state = seed >>> 0;
  const random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  const beats: number[] = [];
  function sound(start: number, duration: number, pan: number, render: (t: number) => number) {
    const offset = Math.round(start * beat * rate),
      len = Math.round(duration * rate);
    const l = Math.sqrt(1 - pan),
      r = Math.sqrt(1 + pan);
    for (let i = 0; i < len && offset + i < n; i++) {
      const v = render(i / rate) * Math.min(1, i / 80, (len - i) / 500);
      left[offset + i] += l * v;
      right[offset + i] += r * v;
    }
  }
  function note(
    at: number,
    midi: number,
    len: number,
    amp: number,
    pan: number,
    voice: "keys" | "pad" | "bass",
  ) {
    const w = tau * 440 * 2 ** ((midi - 69) / 12);
    if (voice === "bass")
      sound(at, len * beat, pan, (t) => amp * (sin(w * t) + 0.19 * sin(2 * w * t)) * Math.exp(-1.65 * t));
    else if (voice === "pad")
      sound(
        at,
        len * beat,
        pan,
        (t) =>
          amp *
          Math.min(1, t / 0.19, (len * beat - t) / 0.25) *
          (sin(w * t) + 0.55 * sin(w * 1.003 * t) + 0.28 * sin(2 * w * t)),
      );
    else
      sound(
        at,
        len * beat,
        pan,
        (t) =>
          amp *
          Math.exp(-(style === 2 ? 2.6 : 4.5) * t) *
          (sin(w * t + 1.35 * Math.exp(-9 * t) * sin(2 * w * t)) +
            0.23 * sin(w * 2.002 * t) +
            0.07 * sin(3 * w * t)),
      );
  }
  const motif = Array.from({ length: 8 }, () => Math.floor(random() * 4));
  for (let bar = 0; bar * 4 * beat < seconds; bar++) {
    const at = bar * 4,
      root = spec.roots[bar % 4];
    const minor = [45, 50].includes(root) || (root === 43 && style === 1) || root === 40;
    const intervals = [0, minor ? 3 : 4, 7, minor || root === 43 ? 10 : 11];
    const lift = bar % 8 >= 4;
    intervals.forEach((step, i) => {
      note(at + i * 0.015, root + 12 + step, 4.3, style === 2 ? 0.052 : 0.025, (i - 1.5) * 0.38, "pad");
      if (style === 1 || style === 2)
        note(at + i * 0.027, root + 12 + step, 2.7, 0.057, (i - 1.5) * 0.3, "keys");
    });
    const bass = style === 0 ? [0, 0.75, 1.5, 2, 2.75, 3.5] : style === 3 ? [0, 1.75, 3.25] : [0, 2.5];
    bass.forEach((b, i) =>
      note(
        at + b,
        root - 12 + (i === 2 && style === 0 ? 12 : 0),
        (bass[i + 1] ?? 4) - b,
        style === 2 ? 0.11 : 0.19,
        0,
        "bass",
      ),
    );
    const rhythm =
      style === 2
        ? [0, 1.5, 2, 3]
        : style === 1
          ? [0.5, 1.75, 2.5, 3.5]
          : style === 3
            ? [0, 0.75, 1.5, 3]
            : [0, 0.5, 1.5, 2, 2.75, 3.5];
    rhythm.forEach((b, i) => {
      const j = motif[(i + (bar % 2) * 2) % 8];
      note(
        at + b + (b % 1 === 0.5 ? spec.swing : 0),
        root + 24 + intervals[j] + (lift && i === 0 ? 12 : 0),
        1.7,
        0.075 + random() * 0.025,
        i % 2 ? 0.26 : -0.26,
        "keys",
      );
    });
    for (let i = 0; i < 4 && (at + i) * beat < seconds; i++) beats.push((at + i) * beat);
    const kicks =
      style === 0 ? [0, 1, 2, 3] : style === 1 ? [0, 1.5, 2.75] : style === 2 ? [0] : [0, 1.75, 3.25];
    for (const k of kicks)
      sound(
        at + k,
        0.46,
        0,
        (t) => 0.39 * Math.exp(-9 * t) * sin(tau * (48 * t + 2.5 * (1 - Math.exp(-40 * t)))),
      );
    if (style === 2 && !lift) continue;
    for (const s of style === 3 || style === 2 ? [2] : [1, 3])
      sound(
        at + s,
        0.24,
        0.04,
        (t) => Math.exp(-19 * t) * (0.21 * (random() * 2 - 1) + 0.115 * sin(tau * 189 * t)),
      );
    let last = 0;
    for (let h = 0; h < 16; h++) {
      if (h % 2 && !(style === 3 && h >= 12) && !(bar % 4 === 3 && h >= 14)) continue;
      sound(at + h / 4 + (h % 4 === 2 ? spec.swing : 0), 0.112, h % 4 ? 0.45 : -0.32, (t) => {
        const noise = random() - 0.5,
          diff = noise - last;
        last = noise;
        return diff * (h % 4 ? 0.083 : 0.045) * Math.exp(-t * (h % 4 === 2 ? 42 : 85));
      });
    }
  }
  const delay = Math.round(0.75 * beat * rate);
  let peak = 0.001;
  for (let i = 0; i < n; i++) {
    if (i >= delay) {
      left[i] += 0.16 * right[i - delay];
      right[i] += 0.16 * left[i - delay];
    }
    const fade = Math.min(1, i / 450, (n - 1 - i) / Math.min(n * 0.2, rate * 0.55));
    left[i] = Math.tanh(left[i] * 1.55) * fade;
    right[i] = Math.tanh(right[i] * 1.55) * fade;
    peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  }
  for (let i = 0; i < n; i++) {
    left[i] *= 0.89 / peak;
    right[i] *= 0.89 / peak;
  }
  return { left, right, beats };
}
export function scoreWave({ left, right }: ReturnType<typeof compose>) {
  const bytes = new ArrayBuffer(44 + left.length * 4),
    v = new DataView(bytes);
  const tag = (offset: number, s: string) =>
    [...s].forEach((c, i) => v.setUint8(offset + i, c.charCodeAt(0)));
  tag(0, "RIFF");
  v.setUint32(4, bytes.byteLength - 8, true);
  tag(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 2, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 4, true);
  v.setUint16(32, 4, true);
  v.setUint16(34, 16, true);
  tag(36, "data");
  v.setUint32(40, bytes.byteLength - 44, true);
  for (let i = 0; i < left.length; i++) {
    v.setInt16(44 + i * 4, left[i] * 32767, true);
    v.setInt16(46 + i * 4, right[i] * 32767, true);
  }
  return bytes;
}
