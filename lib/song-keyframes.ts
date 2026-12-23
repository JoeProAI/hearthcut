import type { BeatGrid, SongShot } from "./song-video";

export interface CastSheet {
  seed: string;
  lead: string;
  wardrobe: string;
  palette: [number, number, number];
  world: string;
}

export function buildCastSheet(style: string, characterNote: string): CastSheet {
  const seed = `${style}|${characterNote}`.trim() || "studio-lead";
  const hash = hash32(seed);
  const palette: [number, number, number] = [40 + (hash % 80), 70 + ((hash >> 8) % 90), 120 + ((hash >> 16) % 100)];
  return {
    seed,
    lead: characterNote.trim() || "the same lead in every shot",
    wardrobe: "locked wardrobe, no costume change",
    palette,
    world: style.trim() || "night exterior, practical lights, 35mm grain",
  };
}

export function mockKeyframe(shot: SongShot, cast: CastSheet, take = 0): string {
  const [r, g, b] = cast.palette;
  const shift = (shot.index * 7 + take * 3) % 18;
  const fill = `rgb(${clamp(r + shift)},${clamp(g + (shift % 9))},${clamp(b - (shift % 11))})`;
  const accent = `rgb(${clamp(r + 80)},${clamp(g + 40)},${clamp(b + 20)})`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
    <rect width="640" height="360" fill="${fill}"/>
    <rect x="36" y="36" width="568" height="288" fill="none" stroke="${accent}" stroke-width="3"/>
    <circle cx="320" cy="150" r="54" fill="${accent}"/>
    <rect x="250" y="214" width="140" height="70" rx="18" fill="${accent}"/>
    <text x="48" y="330" fill="#edf2ff" font-size="22" font-family="IBM Plex Mono, monospace">${escapeXml(shot.id)} · ${shot.section}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function paletteScore(keyframe: string, cast: CastSheet): number {
  const match = /rgb\((\d+),(\d+),(\d+)\)/.exec(decodeURIComponent(keyframe));
  if (!match) return 0.2;
  const sample: [number, number, number] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const dist = Math.hypot(sample[0] - cast.palette[0], sample[1] - cast.palette[1], sample[2] - cast.palette[2]);
  return Math.max(0, 1 - dist / 180);
}

export function applyMockKeyframes(grid: BeatGrid, cast: CastSheet, regenerateId?: string): BeatGrid {
  const shots = grid.shots.map((shot) => {
    if (shot.locked && shot.keyframe && shot.id !== regenerateId) return shot;
    if (regenerateId && shot.id !== regenerateId) return shot;
    const keyframe = mockKeyframe(shot, cast, shot.locked ? shot.selectedTake : 0);
    const score = paletteScore(keyframe, cast);
    const ok = score >= 0.72;
    return {
      ...shot,
      keyframe,
      qc: {
        ok,
        score: Math.round(score * 1000) / 1000,
        note: ok ? "Cast sheet match." : "Keyframe drifted from the cast sheet.",
      },
      takes: shot.takes.map((take) => ({
        ...take,
        preview: mockKeyframe(shot, cast, take.index),
        score: Math.round((0.74 + ((shot.index + take.index) % 5) * 0.04) * 1000) / 1000,
      })),
    };
  });
  return { ...grid, shots };
}

export function consistencyGate(grid: BeatGrid): { ok: boolean; failed: string[] } {
  const failed = grid.shots.filter((shot) => !shot.qc.ok).map((shot) => shot.id);
  return { ok: failed.length === 0 && grid.shots.every((shot) => shot.keyframe), failed };
}

export function pickBestTakes(grid: BeatGrid): BeatGrid {
  return {
    ...grid,
    shots: grid.shots.map((shot) => {
      if (shot.locked) return shot;
      let best = 0;
      shot.takes.forEach((take, index) => {
        if (take.score > shot.takes[best].score) best = index;
      });
      return {
        ...shot,
        selectedTake: best,
        takes: shot.takes.map((take, index) => ({ ...take, selected: index === best })),
      };
    }),
  };
}

export function lockShot(grid: BeatGrid, shotId: string, locked: boolean): BeatGrid {
  return {
    ...grid,
    shots: grid.shots.map((shot) => (shot.id === shotId ? { ...shot, locked } : shot)),
  };
}

export function selectTake(grid: BeatGrid, shotId: string, takeIndex: number): BeatGrid {
  return {
    ...grid,
    shots: grid.shots.map((shot) => {
      if (shot.id !== shotId) return shot;
      const selected = Math.max(0, Math.min(shot.takes.length - 1, takeIndex));
      return {
        ...shot,
        selectedTake: selected,
        takes: shot.takes.map((take, index) => ({ ...take, selected: index === selected })),
      };
    }),
  };
}

function hash32(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function clamp(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (char) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[char] ?? char);
}
