import { starterRateUsd, type JobQuote } from "./billing";
import { GPU_CLASSES, AUTO_STOP_SECONDS, DEFAULT_GPU_IMAGE, SANDBOX_BOOT_SEC } from "./models";
import type { SandboxSpec } from "./types";

export const SONG_PIPELINES = ["fast", "hybrid"] as const;
export type SongPipeline = (typeof SONG_PIPELINES)[number];

export const SONG_ASPECTS = ["16:9", "9:16"] as const;
export type SongAspect = (typeof SONG_ASPECTS)[number];

export const TAKES_PER_SHOT = 3;
export const MIN_PARALLELISM = 1;
export const MAX_PARALLELISM = 8;
export const DEFAULT_SONG_CAP_USD = 25;
export const FAST_CLIP_USD_LOW = 0.035;
export const FAST_CLIP_USD_HIGH = 0.052;
export const HYBRID_WAN_USD_HIGH = 0.12;
export const HYBRID_FINISH_USD_HIGH = 0.42;
export const LTX_TAKE_SEC = 36;
export const WAN_TAKE_SEC = 55;
export const FINISH_PASS_SEC = 90;
export const MAX_SONG_SEC = 240;
export const MIN_SONG_SEC = 8;
export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

export type SongSectionKind = "intro" | "verse" | "chorus" | "drop" | "outro";

export interface SongSection {
  kind: SongSectionKind;
  start: number;
  end: number;
}

export interface SongTake {
  id: string;
  index: number;
  score: number;
  selected: boolean;
  preview: string;
}

export interface SongShot {
  id: string;
  index: number;
  start: number;
  end: number;
  duration: number;
  section: SongSectionKind;
  cut: "hold" | "beat";
  hero: boolean;
  prompt: string;
  locked: boolean;
  keyframe: string;
  qc: { ok: boolean; score: number; note: string };
  takes: SongTake[];
  selectedTake: number;
}

export interface BeatGrid {
  bpm: number;
  durationSec: number;
  beats: number[];
  energy: number[];
  sections: SongSection[];
  shots: SongShot[];
}

export interface SongEstimate {
  pipeline: SongPipeline;
  parallelism: number;
  shots: number;
  takes: number;
  clipUsdLow: number;
  clipUsdHigh: number;
  gpuUsdHigh: number;
  costUsd: number;
  costUsdLow: number;
  runtimeSec: number;
  workerRuntimeSec: number;
  creditCapUsd: number;
  launchAllowed: boolean;
  blockers: { code: "CREDIT_CAP" | "AUTO_STOP_WINDOW" | "EMPTY_SONG"; message: string }[];
}

export interface SongWorkerStatus {
  id: string;
  index: number;
  shotIds: string[];
  status: "queued" | "booting" | "rendering" | "done" | "failed" | "deleted";
  sandboxId?: string;
  spot?: boolean;
  takesDone: number;
  takesTotal: number;
}

export interface SongJob {
  id: string;
  createdAt: string;
  mode: "dry-run" | "live";
  status: "planned" | "keyframes" | "running" | "succeeded" | "failed" | "rejected";
  pipeline: SongPipeline;
  parallelism: number;
  creditCapUsd: number;
  watermark: boolean;
  aspects: SongAspect[];
  style: string;
  characterNote: string;
  source: { kind: "demo" | "upload" | "suno"; label: string };
  audioName?: string;
  intakeName?: string;
  preview?: { mode: "storyboard"; audioUrl?: string };
  ownerId?: string;
  workspaceId?: string;
  credits?: number;
  grid: BeatGrid;
  estimate: SongEstimate;
  workers: SongWorkerStatus[];
  polish: {
    bestTake: true;
    seedvr2: boolean;
    rife: boolean;
    lut: string;
    grain: "35mm";
    loudnorm: true;
  };
  exports: { aspect: SongAspect; path: string; url: string; name?: string }[];
  error?: string;
  sandboxIds: string[];
}

export function isPipeline(value: unknown): value is SongPipeline {
  return value === "fast" || value === "hybrid";
}

export function clampParallelism(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return 4;
  return Math.min(MAX_PARALLELISM, Math.max(MIN_PARALLELISM, Math.round(parsed)));
}

/** Song jobs have their own ceiling. Operators may only lower it. Existing $5 shot caps stay untouched. */
export function songServerCap(env: Record<string, string | undefined> = process.env): number {
  const raw = env.SONG_VIDEO_CREDIT_CAP_USD;
  if (!raw) return DEFAULT_SONG_CAP_USD;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_SONG_CAP_USD;
  return Math.min(DEFAULT_SONG_CAP_USD, parsed);
}

export function resolveSongCap(requested?: number, env: Record<string, string | undefined> = process.env): number {
  const server = songServerCap(env);
  if (requested === undefined || !Number.isFinite(requested)) return server;
  return Math.min(server, Math.max(0.01, requested));
}

export function songVideoAvailability(env: Record<string, string | undefined> = process.env) {
  return {
    dryRun: true,
    live:
      env.ENABLE_SONG_VIDEO === "true" &&
      !!env.DAYTONA_API_KEY &&
      !!(env.HEARTHCUT_GPU_IMAGE || DEFAULT_GPU_IMAGE),
    watermark: env.FREE_WATERMARK_ENABLED === "true",
    creditCapUsd: songServerCap(env),
  };
}

export function songSandboxSpec(name: string, env: Record<string, string | undefined> = process.env): SandboxSpec {
  const gpu = GPU_CLASSES.find((item) => item.id === "rtx-pro-6000")!;
  return {
    name,
    image: env.HEARTHCUT_GPU_IMAGE || DEFAULT_GPU_IMAGE,
    spot: true,
    autoStopInterval: 15,
    autoDeleteInterval: 0,
    ephemeral: true,
    ttlMinutes: 15,
    public: false,
    language: "python",
    labels: { app: "studio", job: "song-video" },
    envVars: {},
    resources: {
      cpu: gpu.cpu,
      memoryGiB: gpu.memoryGiB,
      diskGiB: gpu.diskGiB,
      gpu: 1,
      gpuType: gpu.daytonaGpuType,
    },
  };
}

export function estimateSongJob(input: {
  pipeline: SongPipeline;
  parallelism: number;
  shots: SongShot[];
  creditCapUsd: number;
}): SongEstimate {
  const gpu = GPU_CLASSES.find((item) => item.id === "rtx-pro-6000")!;
  const shots = input.shots.length;
  const takes = shots * TAKES_PER_SHOT;
  const heroes = input.shots.filter((shot) => shot.hero).length;
  const clipUsdLow =
    input.pipeline === "fast"
      ? takes * FAST_CLIP_USD_LOW
      : (takes - heroes * TAKES_PER_SHOT) * FAST_CLIP_USD_LOW + heroes * TAKES_PER_SHOT * 0.08;
  const clipUsdHigh =
    input.pipeline === "fast"
      ? takes * FAST_CLIP_USD_HIGH
      : (takes - heroes * TAKES_PER_SHOT) * FAST_CLIP_USD_HIGH +
        heroes * TAKES_PER_SHOT * HYBRID_WAN_USD_HIGH +
        HYBRID_FINISH_USD_HIGH;
  const perTake = input.pipeline === "hybrid" ? Math.max(LTX_TAKE_SEC, WAN_TAKE_SEC) : LTX_TAKE_SEC;
  const finish = input.pipeline === "hybrid" ? FINISH_PASS_SEC : 36;
  const workSec = takes * perTake + finish;
  const workerRuntimeSec = SANDBOX_BOOT_SEC + Math.ceil(workSec / input.parallelism);
  const runtimeSec = workerRuntimeSec;
  const gpuUsdHigh = input.parallelism * workerRuntimeSec * gpu.usdPerSecond;
  const costUsd = Math.max(clipUsdHigh, gpuUsdHigh);
  const costUsdLow = Math.max(clipUsdLow, input.parallelism * workerRuntimeSec * (gpu.usdPerHourLow / 3600));
  const blockers: SongEstimate["blockers"] = [];
  if (!(shots > 0)) blockers.push({ code: "EMPTY_SONG", message: "Analyze a song before launching GPUs." });
  if (costUsd > input.creditCapUsd + 1e-9) {
    blockers.push({
      code: "CREDIT_CAP",
      message: `Estimated cost $${costUsd.toFixed(2)} exceeds the $${input.creditCapUsd.toFixed(2)} song cap.`,
    });
  }
  if (workerRuntimeSec > AUTO_STOP_SECONDS) {
    blockers.push({
      code: "AUTO_STOP_WINDOW",
      message: `Each worker is planned at ${workerRuntimeSec}s, past the 15-minute spot auto-stop. Raise GPU parallelism.`,
    });
  }
  return {
    pipeline: input.pipeline,
    parallelism: input.parallelism,
    shots,
    takes,
    clipUsdLow,
    clipUsdHigh,
    gpuUsdHigh,
    costUsd,
    costUsdLow,
    runtimeSec,
    workerRuntimeSec,
    creditCapUsd: input.creditCapUsd,
    launchAllowed: blockers.length === 0,
    blockers,
  };
}

export function shardShots(shots: SongShot[], parallelism: number): SongShot[][] {
  const lanes = Math.min(parallelism, Math.max(1, shots.length));
  const shards: SongShot[][] = Array.from({ length: lanes }, () => []);
  shots.forEach((shot, index) => {
    shards[index % lanes].push(shot);
  });
  return shards.filter((shard) => shard.length > 0);
}

export function sandboxCostUsd(runtimeSec: number): number {
  const gpu = GPU_CLASSES.find((item) => item.id === "rtx-pro-6000")!;
  return Math.max(0.01, runtimeSec * gpu.usdPerSecond);
}

export function quoteSongJob(estimate: SongEstimate): JobQuote {
  const credits = Math.max(1, Math.ceil(estimate.costUsd / starterRateUsd()));
  return {
    band: "generate",
    label: estimate.pipeline === "hybrid" ? "Song to Video · Hybrid" : "Song to Video · Fast LTX-2.5",
    credits,
    spotLowUsd: estimate.costUsdLow,
    spotHighUsd: estimate.costUsd,
    freeEligible: false,
    fourK: false,
    note: "Live song renders reserve studio credits before any Spot GPU starts.",
  };
}
