import type { ClipEffects } from "./timeline";

export const STAGE_IDS = [
  "ltx-2.5",
  "comfy-v2v",
  "rife",
  "square-frame",
  "beat-sync",
  "upscale",
  "loudnorm-mix",
] as const;

export type StageId = (typeof STAGE_IDS)[number];

export const GPU_IDS = ["rtx-pro-6000", "h200", "b300"] as const;

export type GpuId = (typeof GPU_IDS)[number];

export type AspectId = "1:1" | "9:16" | "16:9";

export type TrackId = "video" | "audio";

export interface Grade {
  contrast: number;
  saturation: number;
  sharpen: number;
}

export interface ManifestClip extends Partial<ClipEffects> {
  id: string;
  name: string;
  track: TrackId;
  start: number;
  inPoint: number;
  outPoint: number;
  width?: number;
  height?: number;
  hasAudio?: boolean;
  grade?: Grade;
  volume?: number;
}

export interface ManifestCaption {
  text: string;
  start: number;
  end: number;
}

export interface ModelPicks {
  generator: string;
  vfx: string;
  interp: string;
  upscale: string;
  matte: string;
  foley: string;
  icLoras: string[];
}

export interface JobManifest {
  projectName: string;
  aspect: AspectId;
  fps: 30 | 60;
  clips: ManifestClip[];
  captions: ManifestCaption[];
  stages: StageId[];
  beatMarkers: number[];
  contactSheet?: boolean;
  coverFrame?: boolean;
  creditCapUsd?: number;
  modelPicks?: ModelPicks;
  /** Cloud delivery. 2160 is a paid-pack unlock. Browser WebM stays 1080. */
  delivery?: "1080" | "2160";
}

export interface SandboxResources {
  cpu: number;
  memoryGiB: number;
  diskGiB: number;
  gpu: 1;
  gpuType: "RTX-PRO-6000" | "H200" | "B300";
}

export interface SandboxSpec {
  name?: string;
  image: string;
  spot: true;
  autoStopInterval: 15;
  autoDeleteInterval: 0;
  ephemeral: true;
  ttlMinutes: 15;
  public: false;
  language: "python";
  resources: SandboxResources;
  labels: Record<string, string>;
  envVars: Record<string, string>;
}

export interface Blocker {
  code: "CREDIT_CAP" | "AUTO_STOP_WINDOW" | "EMPTY_TIMELINE";
  message: string;
}

export interface Estimate {
  videoDurationSec: number;
  runtimeSec: number;
  /** High end of the spot range. The credit cap uses this number. */
  costUsd: number;
  /** Low end of the spot range, same runtime. */
  costUsdLow: number;
  gpuId: GpuId;
  gpuLabel: string;
  gpuVramGb: number;
  peakVramGb: number;
  usdPerSecond: number;
  usdPerHourLow: number;
  usdPerHourHigh: number;
  blockers: Blocker[];
  launchAllowed: boolean;
  stageLoads: { stageId: StageId; loadSec: number; runSec: number }[];
}

export interface ComfyNode {
  class_type: string;
  inputs: Record<string, string | number | boolean | unknown[]>;
  _meta: { title: string; hfId?: string; pack?: string; license?: string };
}

export interface ComfyWorkflow {
  client_id: string;
  prompt: Record<string, ComfyNode>;
  extra_data: {
    hearthcut: {
      models: { stageId: string; hfId: string; name: string; license: string; gated: boolean }[];
      gatedNote?: string;
    };
  };
}

export interface PlanInputFile {
  fileName: string;
  label: string;
  durationSec: number;
  kind: TrackId;
}

export interface JobPlan {
  projectName: string;
  slug: string;
  aspect: AspectId;
  fps: number;
  outputFps: number;
  width: number;
  height: number;
  blurFill: boolean;
  videoDurationSec: number;
  stages: StageId[];
  estimate: Estimate;
  creditCapUsd: number;
  ffmpegScript: string;
  ffmpegArgv: string[][];
  sandboxCommands: string[][];
  comfy: { enabled: boolean; workflow: ComfyWorkflow };
  sandbox: SandboxSpec;
  guardrails: {
    spotOnly: true;
    createFromSnapshot: false;
    autoStopMinutes: 15;
    ttlMinutes: 15;
    creditCapUsd: number;
    cleanup: "finally";
  };
  inputs: PlanInputFile[];
}

export type JobStatus = "dry-run" | "rejected" | "running" | "succeeded" | "failed";

export interface JobRecord {
  id: string;
  createdAt: string;
  mode: "dry-run" | "live";
  status: JobStatus;
  plan: JobPlan;
  error?: string;
  sandboxId?: string;
  logTail?: string;
  workerResult?: unknown;
  billing?: {
    mode: "free" | "paid";
    credits: number;
    watermark: boolean;
  };
}
