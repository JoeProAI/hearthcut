import type { AspectId, StageId } from "./types";
import type { Clip, Grade } from "./timeline";
import { DEFAULT_GRADE, splitAtAll, trimEnds } from "./timeline";

export interface TemplateDefinition {
  id: string;
  name: string;
  summary: string;
  aspect: AspectId;
  fps: 30 | 60;
  stages: StageId[];
  grade: Grade;
  caption: string;
  trimHeadSec: number;
  trimTailSec: number;
  splitOnBeats: boolean;
  contactSheet: boolean;
  coverFrame: boolean;
}

export const TEMPLATES: TemplateDefinition[] = [
  {
    id: "x-square-social",
    name: "X Square Social Cut",
    summary: "9:16 to 1080x1080 blurred-side fill, 30fps smooth, light grade, music and foley mix.",
    aspect: "1:1",
    fps: 30,
    stages: ["square-frame", "loudnorm-mix"],
    grade: { contrast: 1.06, saturation: 1.12, sharpen: 0.18 },
    caption: "HEARTHCUT",
    trimHeadSec: 0,
    trimTailSec: 0,
    splitOnBeats: false,
    contactSheet: false,
    coverFrame: true,
  },
  {
    id: "beat-montage",
    name: "Beat-Synced Viral Montage",
    summary: "Transient beat detection and hard cuts on the beat.",
    aspect: "9:16",
    fps: 30,
    stages: ["beat-sync", "loudnorm-mix"],
    grade: { contrast: 1.1, saturation: 1.18, sharpen: 0.28 },
    caption: "",
    trimHeadSec: 0,
    trimTailSec: 0,
    splitOnBeats: true,
    contactSheet: false,
    coverFrame: false,
  },
  {
    id: "comfy-vfx",
    name: "ComfyUI GPU VFX & Relight Pass",
    summary: "LTX-2.5 generation plus Bernini-R (or Wan VACE) on a spot RTX PRO 6000.",
    aspect: "16:9",
    fps: 30,
    stages: ["ltx-2.5", "comfy-v2v"],
    grade: { contrast: 1.04, saturation: 0.96, sharpen: 0.08 },
    caption: "",
    trimHeadSec: 0,
    trimTailSec: 0,
    splitOnBeats: false,
    contactSheet: false,
    coverFrame: true,
  },
  {
    id: "smooth-upscale",
    name: "60fps Smooth + Upscale Batch",
    summary: "RIFE 4.26 or FILM to 60fps, then SeedVR2 or FlashVSR, on RTX PRO 6000.",
    aspect: "16:9",
    fps: 60,
    stages: ["rife", "upscale"],
    grade: { contrast: 1.02, saturation: 1.04, sharpen: 0.35 },
    caption: "",
    trimHeadSec: 0,
    trimTailSec: 0,
    splitOnBeats: false,
    contactSheet: false,
    coverFrame: false,
  },
  {
    id: "story-contact",
    name: "Multi-Clip Story + Contact Sheet",
    summary: "Auto-trim heads and tails, loudnorm, contact sheet and cover frame.",
    aspect: "16:9",
    fps: 30,
    stages: ["loudnorm-mix"],
    grade: { contrast: 1.03, saturation: 1.02, sharpen: 0.12 },
    caption: "",
    trimHeadSec: 0.15,
    trimTailSec: 0.15,
    splitOnBeats: false,
    contactSheet: true,
    coverFrame: true,
  },
];

export function templateById(id: string): TemplateDefinition | undefined {
  return TEMPLATES.find((template) => template.id === id);
}

export function applyTemplateClips(
  video: Clip[],
  template: TemplateDefinition,
  beats: number[],
  assetDuration: (assetId: string) => number,
): Clip[] {
  let next = video.map((clip) => {
    const graded = { ...clip, grade: { ...template.grade } };
    if (template.trimHeadSec <= 0 && template.trimTailSec <= 0) return graded;
    return trimEnds(graded, template.trimHeadSec, template.trimTailSec, assetDuration(clip.assetId));
  });
  if (template.splitOnBeats && beats.length > 0) {
    next = splitAtAll(next, beats);
  }
  return next;
}

export function emptyGrade(): Grade {
  return { ...DEFAULT_GRADE };
}
