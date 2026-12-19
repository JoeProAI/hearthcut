import type { GpuId, ModelPicks, SandboxResources, StageId } from "./types";

export interface GpuClass {
  id: GpuId;
  label: string;
  vramGb: number;
  cpu: number;
  memoryGiB: number;
  diskGiB: number;
  daytonaGpuType: SandboxResources["gpuType"];
  /** High end of the published spot range. The credit cap uses this rate. */
  usdPerSecond: number;
  usdPerHourLow: number;
  usdPerHourHigh: number;
  note: string;
}

export type ModelRole = "generator" | "vfx" | "ic-lora" | "interp" | "upscale" | "matte" | "foley";

export interface ModelRecord {
  id: string;
  name: string;
  role: ModelRole;
  task: string;
  hfId: string;
  hfRevision: string;
  license: string;
  licenseNotes: string;
  vramGb: number;
  vramNotes: string;
  minGpu: GpuId;
  gated: boolean;
  notes: string;
}

export interface StageRecord {
  id: StageId;
  label: string;
  chip: string;
  summary: string;
  kind: "ffmpeg" | "comfy";
  /** Default model ids used when a job does not send picks. */
  modelIds: string[];
  /** Wall-clock model load, planned from the Dec 18 audit. */
  modelLoadSec: number;
  /** GPU seconds per output second. LTX uses the slower published 4K bound. */
  secondsPerOutputSecond: number;
}

export const DEFAULT_CREDIT_CAP_USD = 5;
export const AUTO_STOP_MINUTES = 15;
export const AUTO_STOP_SECONDS = AUTO_STOP_MINUTES * 60;
export const SANDBOX_BOOT_SEC = 20;
export const DEFAULT_GPU_IMAGE = "pytorch/pytorch:2.11.0-cuda12.8-cudnn9-runtime";

const PRO_6000_HIGH = 3.41;
const H200_SPOT = 2.87;
const B300_SPOT = 5.17;

export const GPU_CLASSES: GpuClass[] = [
  {
    id: "rtx-pro-6000",
    label: "RTX PRO 6000",
    vramGb: 96,
    cpu: 8,
    memoryGiB: 64,
    diskGiB: 150,
    daytonaGpuType: "RTX-PRO-6000",
    usdPerHourLow: 1.95,
    usdPerHourHigh: PRO_6000_HIGH,
    usdPerSecond: PRO_6000_HIGH / 3600,
    note: "Default spot box. Spot $1.95/hr guard to about $3.41/hr. CPU and RAM add about $0.40–$1.40/hr. The whole commercial stack fits here.",
  },
  {
    id: "h200",
    label: "H200",
    vramGb: 141,
    cpu: 16,
    memoryGiB: 128,
    diskGiB: 200,
    daytonaGpuType: "H200",
    usdPerHourLow: H200_SPOT,
    usdPerHourHigh: H200_SPOT,
    usdPerSecond: H200_SPOT / 3600,
    note: "Headroom for bf16, a longer 4K pass, or several models resident. Spot $2.87/hr. Not required for this stack.",
  },
  {
    id: "b300",
    label: "B300",
    vramGb: 275,
    cpu: 16,
    memoryGiB: 192,
    diskGiB: 200,
    daytonaGpuType: "B300",
    usdPerHourLow: B300_SPOT,
    usdPerHourHigh: B300_SPOT,
    usdPerSecond: B300_SPOT / 3600,
    note: "Spot $5.17/hr. Not selected by this stack. Launching one needs an explicit yes.",
  },
];

const LTX_LICENSE = "LTX-2.x Community";
const LTX_LICENSE_NOTES =
  "Free, including commercial use, while annual revenue with affiliates stays under $10M. At or above $10M a paid Commercial Use Agreement is required. Do not ship a product that competes with or is designed to replace Lightricks products. Weights are gated: accept the license on the Hugging Face card before a sandbox can download them.";

export const MODELS: ModelRecord[] = [
  {
    id: "ltx-2.5",
    name: "LTX-2.5",
    role: "generator",
    task: "Synced video and audio, native multishot, Retake",
    hfId: "Lightricks/LTX-2.5",
    hfRevision: "main",
    license: LTX_LICENSE,
    licenseNotes: LTX_LICENSE_NOTES,
    vramGb: 95,
    vramNotes:
      "Minimum 32 GB VRAM, 32 GB RAM, 100 GB disk. 4K best-quality peak 72.8–94.7 GiB, so it fits RTX PRO 6000 and is tight at 4K.",
    minGpu: "rtx-pro-6000",
    gated: true,
    notes:
      "Default generator. 22B. Diffusers pack is Lightricks/LTX-2.5-Diffusers. ComfyUI pack is Lightricks/ComfyUI-LTXVideo. Cold start to ready is about 3 min 10 s. Plan 4K with the slower published wall time until a box is measured.",
  },
  {
    id: "wan-2.2-a14b",
    name: "Wan 2.2 A14B",
    role: "generator",
    task: "Text and image to video",
    hfId: "Wan-AI/Wan2.2-T2V-A14B",
    hfRevision: "main",
    license: "Apache 2.0",
    licenseNotes: "Apache 2.0. Commercial use is allowed.",
    vramGb: 81,
    vramNotes: "A14B peaked about 81 GiB. Fits RTX PRO 6000.",
    minGpu: "rtx-pro-6000",
    gated: false,
    notes:
      "Wan 2.2 base (A14B). The Dec 18 audit names this family on the Wan-AI org. The VACE repos below are the ones with full card URLs in that audit.",
  },
  {
    id: "wan-2.2-ti2v-5b",
    name: "Wan 2.2 TI2V-5B",
    role: "generator",
    task: "Text and image to video, lighter 5B",
    hfId: "Wan-AI/Wan2.2-TI2V-5B",
    hfRevision: "main",
    license: "Apache 2.0",
    licenseNotes: "Apache 2.0. Commercial use is allowed.",
    vramGb: 40,
    vramNotes: "5B planning figure. Fits RTX PRO 6000 with room to spare.",
    minGpu: "rtx-pro-6000",
    gated: false,
    notes: "Wan 2.2 TI2V-5B, the lighter base the audit names next to A14B.",
  },
  {
    id: "bernini-r",
    name: "Bernini-R",
    role: "vfx",
    task: "Video edit and relight",
    hfId: "ByteDance/Bernini-R",
    hfRevision: "main",
    license: "Apache 2.0",
    licenseNotes: "Apache 2.0. Commercial use is allowed.",
    vramGb: 81,
    vramNotes: "Built on Wan 2.2 A14B. Planned at the A14B peak, which fits RTX PRO 6000.",
    minGpu: "rtx-pro-6000",
    gated: false,
    notes: "Default VFX model. Comfy native pack is Comfy-Org/Bernini-R.",
  },
  {
    id: "wan-2.2-vace-fun",
    name: "Wan 2.2 VACE-Fun",
    role: "vfx",
    task: "Video edit, reference, and control",
    hfId: "alibaba-pai/Wan2.2-VACE-Fun-A14B",
    hfRevision: "main",
    license: "Apache 2.0",
    licenseNotes: "Apache 2.0. Commercial use is allowed.",
    vramGb: 81,
    vramNotes: "A14B-class. Fits RTX PRO 6000.",
    minGpu: "rtx-pro-6000",
    gated: false,
    notes: "Verified card: huggingface.co/alibaba-pai/Wan2.2-VACE-Fun-A14B.",
  },
  {
    id: "wan-2.1-vace",
    name: "Wan 2.1 VACE",
    role: "vfx",
    task: "Video edit and control",
    hfId: "Wan-AI/Wan2.1-VACE-14B",
    hfRevision: "main",
    license: "Apache 2.0",
    licenseNotes: "Apache 2.0. Commercial use is allowed.",
    vramGb: 72,
    vramNotes: "14B. Fits RTX PRO 6000.",
    minGpu: "rtx-pro-6000",
    gated: false,
    notes: "Verified card: huggingface.co/Wan-AI/Wan2.1-VACE-14B.",
  },
  {
    id: "ltx-ic-clean-plate",
    name: "Clean Plate",
    role: "ic-lora",
    task: "LTX-2.5 IC-LoRA",
    hfId: "Lightricks/LTX-2.5-22b-IC-LoRA-Clean-Plate",
    hfRevision: "main",
    license: LTX_LICENSE,
    licenseNotes: LTX_LICENSE_NOTES,
    vramGb: 95,
    vramNotes: "Adapter on LTX-2.5. Peak stays inside the generator's 4K envelope.",
    minGpu: "rtx-pro-6000",
    gated: true,
    notes: "Gated, same LTX-2.x Community license as the base weights.",
  },
  {
    id: "ltx-ic-alpha-gen",
    name: "Alpha Gen",
    role: "ic-lora",
    task: "LTX-2.5 IC-LoRA",
    hfId: "Lightricks/LTX-2.5-22b-IC-LoRA-Alpha-Gen",
    hfRevision: "main",
    license: LTX_LICENSE,
    licenseNotes: LTX_LICENSE_NOTES,
    vramGb: 95,
    vramNotes: "Adapter on LTX-2.5.",
    minGpu: "rtx-pro-6000",
    gated: true,
    notes: "Gated, same LTX-2.x Community license as the base weights.",
  },
  {
    id: "ltx-ic-ingredients",
    name: "Ingredients",
    role: "ic-lora",
    task: "LTX-2.5 IC-LoRA",
    hfId: "Lightricks/LTX-2.5-22b-IC-LoRA-Ingredients",
    hfRevision: "main",
    license: LTX_LICENSE,
    licenseNotes: LTX_LICENSE_NOTES,
    vramGb: 95,
    vramNotes: "Adapter on LTX-2.5.",
    minGpu: "rtx-pro-6000",
    gated: true,
    notes: "Gated, same LTX-2.x Community license as the base weights.",
  },
  {
    id: "ltx-ic-day-to-night",
    name: "Day-to-Night",
    role: "ic-lora",
    task: "LTX-2.5 IC-LoRA",
    hfId: "Lightricks/LTX-2.5-22b-IC-LoRA-Day-To-Night",
    hfRevision: "main",
    license: LTX_LICENSE,
    licenseNotes: LTX_LICENSE_NOTES,
    vramGb: 95,
    vramNotes: "Adapter on LTX-2.5.",
    minGpu: "rtx-pro-6000",
    gated: true,
    notes: "Gated, same LTX-2.x Community license as the base weights.",
  },
  {
    id: "ltx-ic-colorization",
    name: "Colorization",
    role: "ic-lora",
    task: "LTX-2.5 IC-LoRA",
    hfId: "Lightricks/LTX-2.5-22b-IC-LoRA-Colorization",
    hfRevision: "main",
    license: LTX_LICENSE,
    licenseNotes: LTX_LICENSE_NOTES,
    vramGb: 95,
    vramNotes: "Adapter on LTX-2.5.",
    minGpu: "rtx-pro-6000",
    gated: true,
    notes: "Gated, same LTX-2.x Community license as the base weights.",
  },
  {
    id: "ltx-ic-deblur",
    name: "Deblur",
    role: "ic-lora",
    task: "LTX-2.5 IC-LoRA",
    hfId: "Lightricks/LTX-2.5-22b-IC-LoRA-Deblur",
    hfRevision: "main",
    license: LTX_LICENSE,
    licenseNotes: LTX_LICENSE_NOTES,
    vramGb: 95,
    vramNotes: "Adapter on LTX-2.5.",
    minGpu: "rtx-pro-6000",
    gated: true,
    notes: "Gated, same LTX-2.x Community license as the base weights.",
  },
  {
    id: "ltx-ic-restore",
    name: "Restore",
    role: "ic-lora",
    task: "LTX-2.5 IC-LoRA",
    hfId: "Lightricks/LTX-2.5-22b-IC-LoRA-Restore",
    hfRevision: "main",
    license: LTX_LICENSE,
    licenseNotes: LTX_LICENSE_NOTES,
    vramGb: 95,
    vramNotes: "Adapter on LTX-2.5.",
    minGpu: "rtx-pro-6000",
    gated: true,
    notes: "Gated, same LTX-2.x Community license as the base weights.",
  },
  {
    id: "rife-426",
    name: "RIFE 4.26",
    role: "interp",
    task: "Frame interpolation",
    hfId: "Comfy-Org/Frame-Interpolation",
    hfRevision: "main",
    license: "MIT",
    licenseNotes: "MIT. Practical-RIFE is github.com/hzwer/Practical-RIFE.",
    vramGb: 4,
    vramNotes: "Small. Fits beside any generator on RTX PRO 6000.",
    minGpu: "rtx-pro-6000",
    gated: false,
    notes: "Default interpolator. The same Comfy pack also ships RIFE 4.25 and FILM.",
  },
  {
    id: "film",
    name: "FILM",
    role: "interp",
    task: "Frame interpolation",
    hfId: "Comfy-Org/Frame-Interpolation",
    hfRevision: "main",
    license: "MIT",
    licenseNotes: "FILM weights in this pack are MIT and Apache 2.0.",
    vramGb: 6,
    vramNotes: "Small. Fits RTX PRO 6000.",
    minGpu: "rtx-pro-6000",
    gated: false,
    notes: "Alternate interpolator in Comfy-Org/Frame-Interpolation.",
  },
  {
    id: "seedvr2-7b",
    name: "SeedVR2 7B",
    role: "upscale",
    task: "Video super-resolution",
    hfId: "ByteDance-Seed/SeedVR2-7B",
    hfRevision: "main",
    license: "Apache 2.0",
    licenseNotes: "Apache 2.0. Commercial use is allowed.",
    vramGb: 24,
    vramNotes: "7B. Fits RTX PRO 6000. Comfy repack is Comfy-Org/SeedVR2 (fp16, fp8, int8, mxfp8, nvfp4).",
    minGpu: "rtx-pro-6000",
    gated: false,
    notes: "Default upscaler. Sharp 7B variant.",
  },
  {
    id: "seedvr2-3b",
    name: "SeedVR2 3B",
    role: "upscale",
    task: "Video super-resolution, speed",
    hfId: "Comfy-Org/SeedVR2",
    hfRevision: "main",
    license: "Apache 2.0",
    licenseNotes: "Apache 2.0. Commercial use is allowed.",
    vramGb: 16,
    vramNotes: "3B speed variant in the Comfy-Org/SeedVR2 repack. The 7B card is ByteDance-Seed/SeedVR2-7B.",
    minGpu: "rtx-pro-6000",
    gated: false,
    notes: "Speed variant. Same license as the 7B weights.",
  },
  {
    id: "flashvsr",
    name: "FlashVSR",
    role: "upscale",
    task: "Fast video super-resolution",
    hfId: "JunhaoZhuang/FlashVSR-v1.1",
    hfRevision: "main",
    license: "Apache 2.0",
    licenseNotes: "Apache 2.0. Commercial use is allowed.",
    vramGb: 12,
    vramNotes: "v1.1. Fits RTX PRO 6000.",
    minGpu: "rtx-pro-6000",
    gated: false,
    notes: "Fast alternate to SeedVR2.",
  },
  {
    id: "ltx-ic-2x",
    name: "LTX 2x upscaler",
    role: "upscale",
    task: "LTX-2.5 pixel spatial upscaler",
    hfId: "Lightricks/LTX-2.5-22b-IC-LoRA-Pixel-Spatial-Upscaler",
    hfRevision: "main",
    license: LTX_LICENSE,
    licenseNotes: LTX_LICENSE_NOTES,
    vramGb: 95,
    vramNotes: "2x IC-LoRA on LTX-2.5. Uses the generator's VRAM envelope.",
    minGpu: "rtx-pro-6000",
    gated: true,
    notes: "Gated 2x upscaler. Same license acceptance as LTX-2.5.",
  },
  {
    id: "birefnet",
    name: "BiRefNet",
    role: "matte",
    task: "Matting",
    hfId: "ZhengPeng7/BiRefNet",
    hfRevision: "main",
    license: "MIT",
    licenseNotes: "MIT. Comfy pack is Comfy-Org/BiRefNet.",
    vramGb: 6,
    vramNotes: "Small. Fits RTX PRO 6000.",
    minGpu: "rtx-pro-6000",
    gated: false,
    notes: "Default matte.",
  },
  {
    id: "sam-2.1",
    name: "SAM 2.1",
    role: "matte",
    task: "Video segmentation",
    hfId: "facebook/sam2.1-hiera-large",
    hfRevision: "main",
    license: "Apache 2.0",
    licenseNotes: "Apache 2.0. Commercial use is allowed.",
    vramGb: 8,
    vramNotes: "Hiera large. Fits RTX PRO 6000.",
    minGpu: "rtx-pro-6000",
    gated: false,
    notes: "Alternate matte. This is SAM 2.1, not SAM 3.",
  },
  {
    id: "hunyuan-foley",
    name: "HunyuanVideo-Foley",
    role: "foley",
    task: "Video-to-audio foley",
    hfId: "tencent/HunyuanVideo-Foley",
    hfRevision: "main",
    license: "Tencent Hunyuan Community",
    licenseNotes: "US use is allowed. EU, UK, and South Korea are not.",
    vramGb: 16,
    vramNotes: "Fits RTX PRO 6000 next to a light FFmpeg finish.",
    minGpu: "rtx-pro-6000",
    gated: false,
    notes: "Default foley. Territory limit is part of the license, not a download gate.",
  },
];

export const DEFAULT_MODEL_PICKS: ModelPicks = {
  generator: "ltx-2.5",
  vfx: "bernini-r",
  interp: "rife-426",
  upscale: "seedvr2-7b",
  matte: "birefnet",
  foley: "hunyuan-foley",
  icLoras: [],
};

export const STAGES: StageRecord[] = [
  {
    id: "ltx-2.5",
    label: "Open-weight video gen",
    chip: "GENERATE",
    summary: "Default is LTX-2.5. Wan 2.2 A14B and TI2V-5B are the Apache 2.0 alternates.",
    kind: "comfy",
    modelIds: ["ltx-2.5"],
    modelLoadSec: 190,
    secondsPerOutputSecond: 154.8,
  },
  {
    id: "comfy-v2v",
    label: "Bernini-R / Wan VFX",
    chip: "VFX",
    summary:
      "Bernini-R by default. Wan 2.2 VACE-Fun and Wan 2.1 VACE are the other Apache 2.0 edits. Matte is BiRefNet or SAM 2.1.",
    kind: "comfy",
    modelIds: ["bernini-r", "birefnet"],
    modelLoadSec: 90,
    secondsPerOutputSecond: 6,
  },
  {
    id: "rife",
    label: "RIFE 4.26 / FILM",
    chip: "60FPS",
    summary: "RIFE 4.26 by default, FILM as the other MIT interpolator, both from Comfy-Org/Frame-Interpolation.",
    kind: "comfy",
    modelIds: ["rife-426"],
    modelLoadSec: 12,
    secondsPerOutputSecond: 1.4,
  },
  {
    id: "square-frame",
    label: "Square social",
    chip: "1:1",
    summary: "1080 square with a blurred side fill. FFmpeg only, so this pass adds no model.",
    kind: "ffmpeg",
    modelIds: [],
    modelLoadSec: 0,
    secondsPerOutputSecond: 0.28,
  },
  {
    id: "beat-sync",
    label: "Beat sync",
    chip: "BEATS",
    summary: "Flash frames on the detected markers. FFmpeg only.",
    kind: "ffmpeg",
    modelIds: [],
    modelLoadSec: 0,
    secondsPerOutputSecond: 0.22,
  },
  {
    id: "upscale",
    label: "SeedVR2 / FlashVSR",
    chip: "UPSCALE",
    summary: "SeedVR2 7B by default. 3B, FlashVSR, and the gated LTX 2x IC-LoRA are the other picks.",
    kind: "comfy",
    modelIds: ["seedvr2-7b"],
    modelLoadSec: 40,
    secondsPerOutputSecond: 3,
  },
  {
    id: "loudnorm-mix",
    label: "Foley and loudnorm",
    chip: "AUDIO",
    summary: "HunyuanVideo-Foley, then EBU R128 loudnorm. US only under the Hunyuan community license.",
    kind: "ffmpeg",
    modelIds: ["hunyuan-foley"],
    modelLoadSec: 18,
    secondsPerOutputSecond: 0.3,
  },
];

const ROLE_KEYS = ["generator", "vfx", "interp", "upscale", "matte", "foley"] as const;

export function modelById(id: string): ModelRecord | undefined {
  return MODELS.find((model) => model.id === id);
}

export function modelsByRole(role: ModelRole): ModelRecord[] {
  return MODELS.filter((model) => model.role === role);
}

export function stageById(id: StageId): StageRecord {
  const stage = STAGES.find((entry) => entry.id === id);
  if (!stage) throw new Error(`Unknown stage ${id}`);
  return stage;
}

export function gpuById(id: GpuId): GpuClass {
  const gpu = GPU_CLASSES.find((entry) => entry.id === id);
  if (!gpu) throw new Error(`Unknown GPU ${id}`);
  return gpu;
}

function pickForRole(id: string | undefined, role: ModelRole, fallback: string): string {
  const model = id ? modelById(id) : undefined;
  return model && model.role === role ? model.id : fallback;
}

export function resolveModelPicks(partial?: Partial<ModelPicks> | null): ModelPicks {
  const icLoras = Array.isArray(partial?.icLoras)
    ? partial.icLoras.filter((id) => modelById(id)?.role === "ic-lora")
    : DEFAULT_MODEL_PICKS.icLoras;
  return {
    generator: pickForRole(partial?.generator, "generator", DEFAULT_MODEL_PICKS.generator),
    vfx: pickForRole(partial?.vfx, "vfx", DEFAULT_MODEL_PICKS.vfx),
    interp: pickForRole(partial?.interp, "interp", DEFAULT_MODEL_PICKS.interp),
    upscale: pickForRole(partial?.upscale, "upscale", DEFAULT_MODEL_PICKS.upscale),
    matte: pickForRole(partial?.matte, "matte", DEFAULT_MODEL_PICKS.matte),
    foley: pickForRole(partial?.foley, "foley", DEFAULT_MODEL_PICKS.foley),
    icLoras,
  };
}

export function modelsForJob(stageIds: StageId[], picks: ModelPicks): string[] {
  const ids: string[] = [];
  if (stageIds.includes("ltx-2.5")) {
    ids.push(picks.generator);
    if (picks.generator === "ltx-2.5") ids.push(...picks.icLoras);
  }
  if (stageIds.includes("comfy-v2v")) ids.push(picks.vfx, picks.matte);
  if (stageIds.includes("rife")) ids.push(picks.interp);
  if (stageIds.includes("upscale")) ids.push(picks.upscale);
  if (stageIds.includes("loudnorm-mix")) ids.push(picks.foley);
  return ids;
}

export function assertKnownPicks(raw: unknown): { picks: ModelPicks } | { error: string } {
  if (raw === undefined || raw === null) return { picks: resolveModelPicks() };
  if (typeof raw !== "object" || Array.isArray(raw)) return { error: "Model picks must be an object." };
  const body = raw as Record<string, unknown>;
  for (const role of ROLE_KEYS) {
    const value = body[role];
    if (value === undefined) continue;
    if (typeof value !== "string" || modelById(value)?.role !== role) {
      return { error: `Unknown ${role} model.` };
    }
  }
  if (body.icLoras !== undefined) {
    if (!Array.isArray(body.icLoras)) return { error: "IC-LoRA picks must be a list." };
    for (const id of body.icLoras) {
      if (typeof id !== "string" || modelById(id)?.role !== "ic-lora") return { error: "Unknown IC-LoRA." };
    }
  }
  return { picks: resolveModelPicks(body as Partial<ModelPicks>) };
}

export const MUSE = { video: "meta/muse-video-2", image: "meta/muse-image-2" } as const;
