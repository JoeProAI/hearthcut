export interface Grade {
  contrast: number;
  saturation: number;
  sharpen: number;
}

export const TRANSITIONS = { cut: "Cut", crossfade: "Crossfade", "dip-black": "Dip to black", flash: "Flash" };
export const BLENDS = { "source-over": "Normal", screen: "Screen", multiply: "Multiply", overlay: "Overlay", "soft-light": "Soft light" };
export const LOOKS = { none: "None", "35mm-warm": "35mm warm", "teal-cinema": "Teal cinema", "noir-bw": "Noir B&W", "night-glow": "Night glow" };

export interface ClipEffects {
  transitionIn: keyof typeof TRANSITIONS;
  transitionDuration: number;
  blendMode: keyof typeof BLENDS;
  look: keyof typeof LOOKS;
  grain: number;
  vignette: number;
}

export const DEFAULT_EFFECTS: ClipEffects = {
  transitionIn: "cut", transitionDuration: 0.5, blendMode: "source-over", look: "none", grain: 0, vignette: 0,
};

export function normalizeEffects(raw: Partial<ClipEffects>): ClipEffects {
  const { transitionIn, transitionDuration, blendMode, look, grain, vignette } = raw;
  return {
    transitionIn: transitionIn && Object.hasOwn(TRANSITIONS, transitionIn) ? transitionIn : DEFAULT_EFFECTS.transitionIn,
    transitionDuration: typeof transitionDuration === "number" && Number.isFinite(transitionDuration)
      ? clamp(transitionDuration, 0.15, 1.5) : DEFAULT_EFFECTS.transitionDuration,
    blendMode: blendMode && Object.hasOwn(BLENDS, blendMode) ? blendMode : DEFAULT_EFFECTS.blendMode,
    look: look && Object.hasOwn(LOOKS, look) ? look : DEFAULT_EFFECTS.look,
    grain: clamp(grain ?? 0, 0, 100),
    vignette: clamp(vignette ?? 0, 0, 100),
  };
}

// Older edits omit effects. All laid-out clips have concrete, bounded values.
export interface Clip extends Partial<ClipEffects> {
  id: string;
  assetId: string;
  inPoint: number;
  outPoint: number;
  grade: Grade;
  volume: number;
}

export type LaidClip = Clip & ClipEffects & {
  start: number;
  end: number;
};

export const DEFAULT_GRADE: Grade = { contrast: 1, saturation: 1, sharpen: 0 };

export function clipDuration(clip: Clip): number {
  return Math.max(0, clip.outPoint - clip.inPoint);
}

export function layoutTrack(clips: Clip[]): LaidClip[] {
  let cursor = 0;
  return clips.map((clip) => {
    const duration = clipDuration(clip);
    const laid: LaidClip = { ...clip, ...normalizeEffects(clip), start: cursor, end: cursor + duration };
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
  const right: Clip = { ...clip, id: createId("clip"), transitionIn: "cut", inPoint: local };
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

// Center each transition on the existing edit. Limiting each half to half a
// clip prevents adjacent transitions colliding, without moving audio or cuts.
export function transitionAt(clips: LaidClip[], at: number) {
  for (let i = 1; i < clips.length; i++) {
    const incoming = clips[i];
    if (incoming.transitionIn === "cut") continue;
    const outgoing = clips[i - 1];
    const duration = Math.min(incoming.transitionDuration, clipDuration(outgoing), clipDuration(incoming));
    const offset = at - incoming.start;
    if (duration > 0 && Math.abs(offset) <= duration / 2) {
      return { outgoing, incoming, ...transitionMix(incoming.transitionIn, offset / duration + 0.5) };
    }
  }
  return null;
}

export function transitionMix(kind: ClipEffects["transitionIn"], fraction: number) {
  const progress = clamp(fraction, 0, 1);
  const pulse = 1 - Math.abs(2 * progress - 1);
  const black = kind === "dip-black" ? pulse : 0;
  const white = kind === "flash" ? pulse : 0;
  const inOpacity = kind === "crossfade" ? progress : progress < 0.5 ? 0 : 1 - black - white;
  return { progress, inOpacity, outOpacity: 1 - inOpacity - black - white, black, white };
}
