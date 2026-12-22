export interface Grade {
  contrast: number;
  saturation: number;
  sharpen: number;
}

export interface Clip {
  id: string;
  assetId: string;
  inPoint: number;
  outPoint: number;
  grade: Grade;
  volume: number;
}

export interface LaidClip extends Clip {
  start: number;
  end: number;
}

export const DEFAULT_GRADE: Grade = { contrast: 1, saturation: 1, sharpen: 0 };

export function clipDuration(clip: Clip): number {
  return Math.max(0, clip.outPoint - clip.inPoint);
}

export function layoutTrack(clips: Clip[]): LaidClip[] {
  let cursor = 0;
  return clips.map((clip) => {
    const duration = clipDuration(clip);
    const laid: LaidClip = { ...clip, start: cursor, end: cursor + duration };
    cursor += duration;
    return laid;
  });
}

export function trackDuration(clips: Clip[]): number {
  return clips.reduce((total, clip) => total + clipDuration(clip), 0);
}

export function createId(prefix: string): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return `${prefix}_${uuid.slice(0, 8)}`;
  return `${prefix}_${Math.random().toString(16).slice(2, 10)}`;
}

export function splitAtTime(clips: Clip[], time: number, margin = 0.12): { clips: Clip[]; split: boolean } {
  const laid = layoutTrack(clips);
  const index = laid.findIndex((clip) => time > clip.start + margin && time < clip.end - margin);
  if (index < 0) return { clips, split: false };
  const clip = laid[index];
  const local = clip.inPoint + (time - clip.start);
  const left: Clip = { ...clip, id: createId("clip"), outPoint: local };
  const right: Clip = { ...clip, id: createId("clip"), inPoint: local };
  const next = clips.slice();
  next.splice(index, 1, left, right);
  return { clips: next, split: true };
}

export function splitAtAll(clips: Clip[], times: number[]): Clip[] {
  const ordered = [...times].filter((time) => Number.isFinite(time)).sort((a, b) => a - b);
  return ordered.reduce((current, time) => splitAtTime(current, time).clips, clips);
}

export function removeClip(clips: Clip[], id: string): Clip[] {
  return clips.filter((clip) => clip.id !== id);
}

export function moveClip(clips: Clip[], id: string, direction: -1 | 1): Clip[] {
  const index = clips.findIndex((clip) => clip.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= clips.length) return clips;
  const next = clips.slice();
  const [clip] = next.splice(index, 1);
  next.splice(target, 0, clip);
  return next;
}

export function reorderClip(clips: Clip[], fromIndex: number, toIndex: number): Clip[] {
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= clips.length || toIndex >= clips.length) {
    return clips;
  }
  const next = clips.slice();
  const [clip] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, clip);
  return next;
}

export function trimClip(
  clips: Clip[],
  id: string,
  edge: "in" | "out",
  value: number,
  assetDuration: number,
): Clip[] {
  return clips.map((clip) => {
    if (clip.id !== id) return clip;
    const limit = Number.isFinite(assetDuration) ? assetDuration : clip.outPoint;
    if (edge === "in") {
      const inPoint = clamp(value, 0, Math.min(limit, clip.outPoint) - 0.25);
      return { ...clip, inPoint };
    }
    const outPoint = clamp(value, clip.inPoint + 0.25, Math.max(clip.inPoint + 0.25, limit));
    return { ...clip, outPoint };
  });
}

export function trimEnds(clip: Clip, head: number, tail: number, assetDuration: number): Clip {
  const inPoint = clip.inPoint + head;
  const outPoint = clip.outPoint - tail;
  if (outPoint - inPoint < 0.35) return clip;
  return {
    ...clip,
    inPoint: clamp(inPoint, 0, assetDuration),
    outPoint: clamp(outPoint, 0, assetDuration),
  };
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

// Absolute deadlines prevent callback jitter from accumulating. Allow 1 ms for early ticks.
export function captureIndex(elapsed: number, fps: number) {
  return Math.floor((elapsed + 0.001) * fps);
}
