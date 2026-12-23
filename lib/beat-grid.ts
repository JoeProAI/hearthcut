import { detectBeats } from "./beats";
import type { BeatGrid, SongSection, SongSectionKind, SongShot } from "./song-video";
import { TAKES_PER_SHOT } from "./song-video";

const SECTION_ORDER: SongSectionKind[] = ["intro", "verse", "chorus", "drop", "outro"];

export function estimateBpm(beats: number[], fallback = 120): number {
  if (beats.length < 2) return fallback;
  const gaps: number[] = [];
  for (let index = 1; index < beats.length; index += 1) {
    const gap = beats[index] - beats[index - 1];
    if (gap >= 0.28 && gap <= 1.2) gaps.push(gap);
  }
  if (!gaps.length) return fallback;
  gaps.sort((a, b) => a - b);
  const median = gaps[Math.floor(gaps.length / 2)];
  let bpm = 60 / median;
  while (bpm < 70) bpm *= 2;
  while (bpm > 180) bpm /= 2;
  return Math.round(bpm);
}

export function energyCurve(samples: Float32Array, sampleRate: number, buckets = 32): number[] {
  const count = Math.max(8, buckets);
  const size = Math.max(1, Math.floor(samples.length / count));
  const curve: number[] = [];
  for (let bucket = 0; bucket < count; bucket += 1) {
    let sum = 0;
    const start = bucket * size;
    for (let index = 0; index < size; index += 1) {
      const sample = samples[start + index] ?? 0;
      sum += sample * sample;
    }
    curve.push(Math.sqrt(sum / size));
  }
  const peak = Math.max(...curve, 1e-6);
  return curve.map((value) => value / peak);
}

export function detectSections(durationSec: number, energy: number[]): SongSection[] {
  const marks = [0, 0.12, 0.38, 0.55, 0.8, 1].map((part) => Math.round(durationSec * part * 1000) / 1000);
  if (energy.length >= 8) {
    const window = Math.max(2, Math.floor(energy.length / 6));
    let best = 0;
    let bestScore = -1;
    for (let index = 0; index + window <= energy.length; index += 1) {
      const score = energy.slice(index, index + window).reduce((sum, value) => sum + value, 0);
      if (score > bestScore) {
        bestScore = score;
        best = index;
      }
    }
    const dropStart = (best / energy.length) * durationSec;
    const dropEnd = Math.min(durationSec * 0.86, dropStart + durationSec * 0.22);
    if (dropStart > durationSec * 0.28 && dropEnd - dropStart >= 2) {
      marks[3] = Math.round(dropStart * 1000) / 1000;
      marks[4] = Math.round(dropEnd * 1000) / 1000;
      if (marks[2] >= marks[3]) marks[2] = Math.max(marks[1] + 1, marks[3] - durationSec * 0.12);
    }
  }
  marks[0] = 0;
  marks[5] = durationSec;
  for (let index = 1; index < marks.length; index += 1) {
    if (marks[index] <= marks[index - 1]) marks[index] = Math.min(durationSec, marks[index - 1] + 0.4);
  }
  marks[5] = durationSec;
  return SECTION_ORDER.map((kind, index) => ({
    kind,
    start: marks[index],
    end: marks[index + 1],
  })).filter((section) => section.end - section.start >= 0.35);
}

function sectionAt(sections: SongSection[], time: number): SongSectionKind {
  return sections.find((section) => time >= section.start && time < section.end)?.kind ?? sections.at(-1)?.kind ?? "verse";
}

function holdBeats(kind: SongSectionKind): number {
  if (kind === "drop") return 1;
  if (kind === "chorus") return 2;
  if (kind === "verse") return 8;
  return 4;
}

const MAX_SHOTS = 180;

function beatMarks(durationSec: number, beats: number[]): number[] {
  const marks = [0];
  for (const beat of beats) {
    if (beat > 0.02 && beat < durationSec - 0.02) marks.push(Math.round(beat * 1000) / 1000);
  }
  marks.push(durationSec);
  return [...new Set(marks)].sort((a, b) => a - b);
}

function chooseEnd(cursor: number, kind: SongSectionKind, marks: number[], durationSec: number, forceLong: boolean): number {
  const later = marks.filter((mark) => mark > cursor + 0.04);
  if (!later.length) return durationSec;
  const minHold = kind === "drop" ? 0.28 : forceLong ? 2.4 : 1.2;
  const maxHold = kind === "drop" && !forceLong ? 0.85 : forceLong ? 8 : 5;
  const preferred = kind === "drop" && !forceLong ? 1 : holdBeats(kind);
  const window = later.filter((mark) => {
    const hold = mark - cursor;
    return hold + 1e-6 >= minHold && hold <= maxHold + 1e-6;
  });
  const pool = window.length ? window : later.filter((mark) => mark - cursor >= minHold);
  const choices = pool.length ? pool : later;
  const targetIndex = Math.min(choices.length - 1, Math.max(0, preferred - 1));
  let end = choices[Math.min(targetIndex, choices.length - 1)] ?? durationSec;
  if (durationSec - end < 0.35) end = durationSec;
  return Math.min(durationSec, end);
}

export function planShots(input: {
  durationSec: number;
  beats: number[];
  sections: SongSection[];
  style: string;
  pipelineHero: boolean;
}): SongShot[] {
  const marks = beatMarks(input.durationSec, input.beats.length ? input.beats : evenBeats(input.durationSec, 120));
  const shots: SongShot[] = [];
  let cursor = 0;
  while (cursor < input.durationSec - 0.05 && shots.length < MAX_SHOTS) {
    const kind = sectionAt(input.sections, cursor);
    const remainingSlots = MAX_SHOTS - shots.length;
    const remainingTime = input.durationSec - cursor;
    const forceLong = remainingSlots <= 1 || remainingTime / remainingSlots > (kind === "drop" ? 0.7 : 3.2);
    const end = shots.length === MAX_SHOTS - 1 ? input.durationSec : chooseEnd(cursor, kind, marks, input.durationSec, forceLong);
    const start = Math.round(cursor * 1000) / 1000;
    const stop = Math.round(end * 1000) / 1000;
    const duration = Math.round((stop - start) * 1000) / 1000;
    const index = shots.length;
    shots.push({
      id: `shot-${String(index + 1).padStart(2, "0")}`,
      index,
      start,
      end: stop,
      duration,
      section: kind,
      cut: kind === "drop" && !forceLong ? "beat" : "hold",
      hero: input.pipelineHero && (kind === "chorus" || kind === "drop"),
      prompt: shotPrompt(kind, input.style, index),
      locked: false,
      keyframe: "",
      qc: { ok: false, score: 0, note: "Waiting for keyframes." },
      takes: Array.from({ length: TAKES_PER_SHOT }, (_, take) => ({
        id: `shot-${index + 1}-take-${take + 1}`,
        index: take,
        score: 0,
        selected: take === 0,
        preview: "",
      })),
      selectedTake: 0,
    });
    cursor = stop;
  }
  if (shots.length) {
    const last = shots[shots.length - 1];
    last.end = input.durationSec;
    last.duration = Math.round((last.end - last.start) * 1000) / 1000;
  }
  return shots;
}

function evenBeats(durationSec: number, bpm: number): number[] {
  const interval = 60 / bpm;
  const beats: number[] = [];
  for (let time = 0; time < durationSec; time += interval) beats.push(Math.round(time * 1000) / 1000);
  return beats;
}

function shotPrompt(kind: SongSectionKind, style: string, index: number): string {
  const direction = style.trim() || "night exterior, practical lights, locked wardrobe, cinematic 35mm";
  const action =
    kind === "drop"
      ? "hard cut, camera punch-in, peak motion"
      : kind === "chorus"
        ? "wider frame, chorus lift, same lead"
        : kind === "verse"
          ? "held performance, slow push, same lead"
          : kind === "intro"
            ? "establish the world, same lead enters"
            : "resolve and hold, same lead exits";
  return `${direction}. Shot ${index + 1}, ${kind}: ${action}. Keep the character identical.`;
}

export function planBeatGrid(input: {
  samples?: Float32Array;
  sampleRate?: number;
  beats?: number[];
  durationSec: number;
  bpmHint?: number;
  style?: string;
  hybrid?: boolean;
  energy?: number[];
}): BeatGrid {
  const durationSec = Math.max(0.5, input.durationSec);
  const sampleRate = input.sampleRate ?? 22050;
  const detected =
    input.beats && input.beats.length
      ? input.beats
      : input.samples
        ? detectBeats(input.samples, sampleRate)
        : evenBeats(durationSec, input.bpmHint ?? 120);
  const beats = detected.filter((beat) => beat >= 0 && beat <= durationSec);
  const bpm = input.bpmHint && input.bpmHint >= 70 && input.bpmHint <= 180 ? Math.round(input.bpmHint) : estimateBpm(beats);
  const energy = input.energy?.length ? input.energy : input.samples ? energyCurve(input.samples, sampleRate) : evenEnergy(durationSec);
  const sections = detectSections(durationSec, energy);
  const shots = planShots({
    durationSec,
    beats: beats.length ? beats : evenBeats(durationSec, bpm),
    sections,
    style: input.style ?? "",
    pipelineHero: !!input.hybrid,
  });
  return { bpm, durationSec, beats: beats.length ? beats : evenBeats(durationSec, bpm), energy, sections, shots };
}

function evenEnergy(durationSec: number): number[] {
  return Array.from({ length: 32 }, (_, index) => {
    const t = index / 31;
    if (t < 0.12) return 0.28;
    if (t < 0.38) return 0.46;
    if (t < 0.55) return 0.7;
    if (t < 0.8) return 0.95;
    return 0.4 + (1 - t) * 0.1;
  }).map((value) => value * Math.min(1, durationSec / 8));
}

export function demoClickTrack(durationSec = 32, bpm = 120, sampleRate = 22050): Float32Array {
  const samples = new Float32Array(Math.ceil(durationSec * sampleRate));
  const interval = 60 / bpm;
  for (let time = 0; time < durationSec; time += interval) {
    const start = Math.floor(time * sampleRate);
    const sectionBoost = time >= durationSec * 0.55 && time < durationSec * 0.8 ? 1 : 0.62;
    for (let offset = 0; offset < Math.floor(sampleRate * 0.04); offset += 1) {
      const index = start + offset;
      if (index >= samples.length) break;
      samples[index] = Math.sin((offset / sampleRate) * 880 * Math.PI * 2) * sectionBoost * (1 - offset / (sampleRate * 0.04));
    }
  }
  return samples;
}
