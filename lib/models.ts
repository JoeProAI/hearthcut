import type { GpuId, StageId } from "./types";

/**
 * Open-weight registry. Hugging Face ids live only in `hfId` so a pin update
 * is a one-line edit. Costs are planning estimates for the spot meter, not a
 * Daytona invoice.
 */
export interface GpuClass {
  id: GpuId;
  label: string;
  vramGb: number;
  daytonaGpuType: "RTX-PRO-6000" | "H200" | "B300";
  /** Planning estimate, USD per second of sandbox wall clock. */
  usdPerSecond: number;
  cpu: number;
  memoryGiB: number;
  diskGiB: number;
}

export interface ModelRecord {
  id: string;
  name: string;
  task: string;
  hfId: string;
  hfRevision: string;
  vramGb: number;
  minGpu: GpuId;
  notes: string;
}

export interface StageRecord {
  id: StageId;
  label: string;
  chip: string;
  kind: "comfy" | "ffmpeg";
  modelIds: string[];
  /** Seconds of model-load wall clock billed before frames move. */
  modelLoadSec: number;
  /** Additional seconds of GPU/CPU time per second of timeline. */
  secondsPerOutputSecond: number;
  summary: string;
}

export const DEFAULT_CREDIT_CAP_USD = 5;
export const AUTO_STOP_MINUTES = 15;
export const AUTO_STOP_SECONDS = AUTO_STOP_MINUTES * 60;
export const SANDBOX_BOOT_SEC = 20;
export const DEFAULT_GPU_IMAGE = "pytorch/pytorch:2.11.0-cuda12.8-cudnn9-runtime";

export const GPU_CLASSES: GpuClass[] = [
  {
    id: "rtx-pro-6000",
    label: "RTX PRO 6000 96GB",
    vramGb: 96,
    daytonaGpuType: "RTX-PRO-6000",
    usdPerSecond: 0.0005,
    cpu: 8,
    memoryGiB: 32,
    diskGiB: 40,
  },
  {
    id: "h200",
    label: "H200 141GB",
    vramGb: 141,
    daytonaGpuType: "H200",
    usdPerSecond: 0.00105,
    cpu: 16,
    memoryGiB: 96,
    diskGiB: 60,
  },
  {
    id: "b300",
    label: "B300 288GB class",
    vramGb: 288,
    daytonaGpuType: "B300",
    usdPerSecond: 0.0022,
    cpu: 16,
    memoryGiB: 128,
    diskGiB: 80,
  },
];

export const MODELS: ModelRecord[] = [
  {
    id: "ltx-2.5",
    name: "LTX 2.5",
    task: "Open-weight text/image-to-video generation",
    hfId: "Lightricks/LTX-Video",
    hfRevision: "main",
    vramGb: 48,
    minGpu: "h200",
    notes: "Swap hfId when the LTX 2.5 checkpoint repo is pinned.",
  },
  {
    id: "wan-vace",
    name: "Wan VACE",
    task: "Video-to-video relight and VFX",
    hfId: "Wan-AI/Wan2.1-VACE-14B",
    hfRevision: "main",
    vramGb: 72,
    minGpu: "h200",
    notes: "VACE 14B is the V2V prior. Replace hfId to move to a newer Wan drop.",
  },
  {
    id: "sam2",
    name: "SAM 2",
    task: "Video matting and object masks",
    hfId: "facebook/sam2-hiera-large",
    hfRevision: "main",
    vramGb: 8,
    minGpu: "rtx-pro-6000",
    notes: "Masks feed the ComfyUI V2V pass.",
  },
  {
    id: "rife",
    name: "RIFE",
    task: "Frame interpolation to 60fps",
    hfId: "AlexWortega/RIFE",
    hfRevision: "main",
    vramGb: 6,
    minGpu: "rtx-pro-6000",
    notes: "Worker prefers the RIFE weights and falls back to ffmpeg minterpolate.",
  },
  {
    id: "realesrgan",
    name: "Real-ESRGAN",
    task: "2x video upscale",
    hfId: "ai-forever/Real-ESRGAN",
    hfRevision: "main",
    vramGb: 6,
    minGpu: "rtx-pro-6000",
    notes: "Upscale model loader in the Comfy workflow. FFmpeg lanczos is the local stand-in.",
  },
  {
    id: "hunyuan-foley",
    name: "Hunyuan Foley",
    task: "Foley and bed mix beside loudnorm",
    hfId: "tencent/HunyuanVideo-Foley",
    hfRevision: "main",
    vramGb: 10,
    minGpu: "rtx-pro-6000",
    notes: "Optional foley weights for the mix pass. Loudnorm itself is FFmpeg.",
  },
];

export const STAGES: StageRecord[] = [
  {
    id: "ltx-2.5",
    label: "LTX 2.5 / Open-Weight Video Gen",
    chip: "LTX 2.5",
    kind: "comfy",
    modelIds: ["ltx-2.5"],
    modelLoadSec: 320,
    secondsPerOutputSecond: 18,
    summary: "Open-weight video generation on the reel's first frame and prompt.",
  },
  {
    id: "comfy-v2v",
    label: "ComfyUI V2V / VFX",
    chip: "V2V / VFX",
    kind: "comfy",
    modelIds: ["wan-vace", "sam2"],
    modelLoadSec: 300,
    secondsPerOutputSecond: 14,
    summary: "Wan video-to-video relight with SAM 2 mattes.",
  },
  {
    id: "rife",
    label: "RIFE 30/60fps Smooth",
    chip: "RIFE 30/60",
    kind: "comfy",
    modelIds: ["rife"],
    modelLoadSec: 24,
    secondsPerOutputSecond: 1.4,
    summary: "Interpolate the master to 60fps. FFmpeg minterpolate stands in until RIFE is on the box.",
  },
  {
    id: "square-frame",
    label: "1080x1080 X Square Blurred-Side Frame",
    chip: "X SQUARE",
    kind: "ffmpeg",
    modelIds: [],
    modelLoadSec: 0,
    secondsPerOutputSecond: 0.28,
    summary: "Full-height center picture, blurred darkened vignette on the sides.",
  },
  {
    id: "beat-sync",
    label: "Beat-Sync Auto-Cut",
    chip: "BEAT CUT",
    kind: "ffmpeg",
    modelIds: [],
    modelLoadSec: 0,
    secondsPerOutputSecond: 0.22,
    summary: "Hard cuts on detected transients. No dissolves.",
  },
  {
    id: "upscale",
    label: "Video Upscale",
    chip: "UPSCALE",
    kind: "comfy",
    modelIds: ["realesrgan"],
    modelLoadSec: 36,
    secondsPerOutputSecond: 2.1,
    summary: "2x upscale. Real-ESRGAN on the GPU, lanczos in the shell script.",
  },
  {
    id: "loudnorm-mix",
    label: "Audio Loudnorm + Mix",
    chip: "LOUDNORM",
    kind: "ffmpeg",
    modelIds: ["hunyuan-foley"],
    modelLoadSec: 18,
    secondsPerOutputSecond: 0.3,
    summary: "EBU R128 loudnorm at -14 LUFS plus the foley model when the GPU is up.",
  },
];

export function modelById(id: string): ModelRecord | undefined {
  return MODELS.find((model) => model.id === id);
}

export function stageById(id: StageId): StageRecord {
  const stage = STAGES.find((item) => item.id === id);
  if (!stage) {
    throw new Error(`Unknown stage ${id}`);
  }
  return stage;
}

export function gpuById(id: GpuId): GpuClass {
  const gpu = GPU_CLASSES.find((item) => item.id === id);
  if (!gpu) {
    throw new Error(`Unknown GPU class ${id}`);
  }
  return gpu;
}
