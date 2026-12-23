// Source times are seconds. Ranges are half open. A revision changes metadata, never the source.
export const FPS = 8;
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export type Sample = {
  motion: number;
  audio: number;
  edge: number;
  signature: number[];
  x: number;
  y: number;
  tracked: boolean;
};
export type Moment = {
  peak: number;
  hook: number;
  reaction: number;
  payoff: number;
  score: number;
  reason: string;
};
export type Beat = { start: number; end: number; peak: number; zoom: number; reason: string };
export type Plan = { name: string; goal: string; beats: Beat[]; loop: boolean };
export const formats = [
  ["Cold open", "X · TikTok"],
  ["Escalation", "Montage"],
  ["Reply loop", "Discord · X"],
  ["Smart vertical", "Reels · Shorts"],
  ["Sound off", "Caption story"],
  ["Poster", "Cover frame"],
];
export const duration = (beats: Beat[]) => beats.reduce((n, b) => n + b.end - b.start, 0);
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const distance = (a: Sample, b: Sample) => avg(a.signature.map((v, i) => Math.abs(v - b.signature[i])));
function norm(a: number[]) {
  const sorted = a.slice().sort((x, y) => x - y),
    high = sorted[Math.floor(a.length * 0.95)] || Math.max(...a);
  return a.map((x) => (high ? clamp(x / high, 0, 1) : 0));
}
export function findMoments(f: Sample[]) {
  const motion = norm(f.map((p) => p.motion)),
    sound = norm(f.map((p) => p.audio));
  const candidates: Moment[] = [];
  for (let i = 1; i < f.length - 2; i++) {
    const start = Math.max(0, i - FPS / 2);
    const hook = avg(motion.slice(start, start + 3 * FPS)) * 0.2 + motion[i] * 0.8;
    const reaction = Math.max(...sound.slice(i - 1, i + 5)) * 0.65 + sound[i] * 0.35;
    const tail = motion.slice(i + 3, i + 13);
    const payoff = clamp((hook - avg(tail)) * 0.7 + 0.3, 0, 1) * Math.min(1, tail.length / 7);
    const score = 0.45 * hook + 0.25 * reaction + 0.3 * payoff;
    const reason =
      hook < 0.12 && reaction < 0.2
        ? "Quiet beat"
        : reaction > hook && reaction > 0.6
          ? "Reaction spike"
          : payoff > 0.72
            ? "Clean payoff"
            : "Impact";
    candidates.push({ peak: i / FPS, hook, reaction, payoff, score, reason });
  }
  const hits: Moment[] = [];
  for (const c of candidates.sort((a, b) => b.score - a.score)) {
    if (hits.length >= Math.min(7, Math.max(1, Math.floor(f.length / FPS / 2)))) break;
    if (hits.every((m) => Math.abs(m.peak - c.peak) >= 1.65) && (c.score >= 0.24 || !hits.length))
      hits.push(c);
  }
  return hits;
}
export function arc(f: Sample[], hits: Moment[]) {
  const ordered = hits.slice().sort((a, b) => a.peak - b.peak);
  let best: Moment[] = [];
  for (const last of ordered) {
    const peers = ordered.filter(
      (h) =>
        h.peak < last.peak &&
        h.hook > 0.35 &&
        last.hook > 0.35 &&
        f
          .slice(Math.round(h.peak * FPS) + 1, Math.round(last.peak * FPS))
          .some(
            (q) =>
              q.motion <
              0.35 * Math.min(f[Math.round(h.peak * FPS)].motion, f[Math.round(last.peak * FPS)].motion),
          ) &&
        distance(
          f[Math.max(0, Math.round(h.peak * FPS) - 5)],
          f[Math.max(0, Math.round(last.peak * FPS) - 5)],
        ) < 0.12 &&
        distance(f[Math.round(h.peak * FPS)], f[Math.round(last.peak * FPS)]) < 0.1,
    );
    if (
      peers.length &&
      last.payoff > 0.36 &&
      last.payoff >= avg(peers.map((h) => h.payoff)) &&
      peers.length >= best.length
    )
      best = [...peers.slice(-3), last];
  }
  return best;
}
export function beat(start: number, end: number, m: Moment, d: number, reason = m.reason): Beat {
  const a = clamp(start, 0, d - 0.125),
    b = clamp(end, a + 0.125, d);
  return { start: a, end: b, peak: clamp(m.peak, a, b - 0.001), zoom: 1, reason };
}
export function loopBeat(f: Sample[], m: Moment) {
  let value = Infinity,
    first = 0,
    last = 2 * FPS;
  const at = Math.round(m.peak * FPS);
  for (let a = Math.max(0, at - 5 * FPS); a <= at; a++) {
    for (let b = Math.max(a + 2 * FPS, at + 1); b <= Math.min(f.length, a + 5 * FPS); b++) {
      const v =
        distance(f[a], f[b - 1]) +
        Math.abs(f[a].motion - f[b - 1].motion) * 0.3 +
        Math.abs((a + b) / 2 - at) * 0.001;
      if (v < value) {
        value = v;
        first = a;
        last = b;
      }
    }
  }
  return beat(first / FPS, last / FPS, m, f.length / FPS, "Matched endpoints");
}
export function activeBeats(f: Sample[], range: Beat) {
  const audio = f.map((q) => q.audio),
    motion = f.map((q) => q.motion);
  const a = Math.max(...audio),
    v = Math.max(...motion);
  const result: Beat[] = [];
  for (let i = Math.floor(range.start * FPS); i < range.end * FPS && i < f.length; i++) {
    if (audio[i] <= Math.max(0.003, 0.11 * a) && motion[i] <= Math.max(0.007, 0.22 * v)) continue;
    const start = Math.max(range.start, (i - 1) / FPS),
      end = Math.min(range.end, (i + 2) / FPS);
    const prev = result.at(-1);
    if (prev && start - prev.end < 0.3) prev.end = end;
    else
      result.push({ ...range, start, end, peak: clamp(i / FPS, start, end - 0.001), reason: "Active beat" });
  }
  return result.length ? result : [range];
}
export function makePlans(f: Sample[], hits: Moment[], pace = 1) {
  const d = f.length / FPS,
    m = hits[0],
    p = m.peak,
    sequence = arc(f, hits);
  const beats = sequence.length ? sequence : hits.slice(0, 4).sort((a, b) => a.peak - b.peak);
  const rise = beats
    .slice(0, -1)
    .map((h, i) =>
      beat(
        h.peak - (0.75 - 0.13 * i) * pace,
        h.peak + 0.18,
        h,
        d,
        sequence.length ? "Attempt " + (i + 1) : h.reason,
      ),
    );
  const finish = beats.at(-1)!;
  if (rise.length && rise[0].start > 3) {
    const intro = f.slice(0, 3 * FPS);
    const t = intro.reduce((best, q, i) => (q.motion > intro[best].motion ? i : best), 0) / FPS;
    if (intro[Math.round(t * FPS)].motion > 0.008) rise.unshift(beat(t - 0.25, t + 0.65, m, d, "Setup"));
  }
  if (!rise.length && p > 1) rise.push(beat(p - 1.3, p - 0.42, m, d, "Lead in"));
  rise.push(beat(finish.peak - 0.4, finish.peak + 2.6, finish, d, "Payoff"));
  const nearby = f
    .map((q, i) => ({ i, v: q.edge }))
    .filter((o) => Math.abs(o.i / FPS - p) <= 0.5)
    .sort((a, b) => b.v - a.v);
  const sharp = nearby[0].i / FPS;
  const edits = [
    [beat(p - 0.5, p + 3.25, m, d)],
    rise,
    [loopBeat(f, m)],
    [beat(p - 1.35, p + 4.5, m, d, "Follow motion")],
    activeBeats(f, beat(0, d, m, d)),
    [beat(sharp, sharp + 1 / FPS, m, d, "Sharpest near peak")],
  ];
  return formats.map(([name, goal], i) => ({ name, goal, beats: edits[i], loop: i === 2 }));
}
export function direct(text: string, plan: Plan, f: Sample[], hits: Moment[]): Plan {
  const s = text.toLowerCase(),
    d = f.length / FPS;
  const before = s.match(/(\d*\.?\d+)\s*s(?:ec(?:onds?)?)?\s+before/),
    zoom = s.match(/zoom\s+(\d+)\s*%/);
  let beats = plan.beats,
    loop = plan.loop,
    changed = false;
  if (before && /every|each/.test(s)) {
    const lead = +before[1];
    if (lead > 3) throw Error("Use a lead of 0 to 3 seconds.");
    beats = hits
      .slice()
      .sort((a, b) => a.peak - b.peak)
      .map((h, i, arr) =>
        beat(
          h.peak - lead,
          i === arr.length - 1 && /last|play out/.test(s)
            ? d
            : Math.min(h.peak + 0.65, (arr[i + 1]?.peak ?? d + lead) - lead),
          h,
          d,
          "Impact candidate",
        ),
      );
    changed = true;
  }
  if (/trim|remove|strip|cut/.test(s) && /dead air|silence/.test(s)) {
    beats = beats.flatMap((b) => activeBeats(f, b));
    changed = true;
  }
  if (/loop/.test(s)) {
    const nearest = hits
      .slice()
      .sort((a, b) => Math.abs(a.peak - beats[0].peak) - Math.abs(b.peak - beats[0].peak))[0];
    beats = [loopBeat(f, nearest)];
    loop = true;
    changed = true;
  }
  if (zoom) {
    const z = +zoom[1] / 100;
    if (z < 1 || z > 2) throw Error("Choose 100 to 200%.");
    beats = beats.map((b) => ({ ...b, zoom: z }));
    changed = true;
  }
  if (!changed) throw Error("Try “trim all dead air” or “zoom 120% on impact”.");
  if (plan.name === formats[2][0] && (duration(beats) < 2 || duration(beats) > 5))
    throw Error("Keep a reply loop between 2 and 5 seconds.");
  return { ...plan, beats, loop };
}
export function trim(b: Beat, side: "start" | "end", delta: number, d: number): Beat {
  const a = side === "start" ? clamp(b.start + delta, 0, b.end - 0.125) : b.start;
  const end = side === "end" ? clamp(b.end + delta, a + 0.125, d) : b.end;
  return { ...b, start: a, end, peak: clamp(b.peak, a, end - 0.001) };
}

// Only portable operations belong in a shared style. Discard commentary and literal copy.
export function portable(text: string) {
  const s = text.toLowerCase();
  const before = s.match(/(\d*\.?\d+)\s*s(?:ec(?:onds?)?)?\s+before/),
    zoom = s.match(/zoom\s+(\d+)\s*%/);
  return [
    before && /every|each/.test(s)
      ? "Cut " +
        Number(before[1]) +
        "s before every impact" +
        (/last|play out/.test(s) ? " and let the last play out" : "")
      : "",
    /trim|remove|strip|cut/.test(s) && /dead air|silence/.test(s) ? "Trim dead air" : "",
    /loop/.test(s) ? "Loop" : "",
    zoom ? "Zoom " + Number(zoom[1]) + "%" : "",
  ]
    .filter(Boolean)
    .join(", ");
}
