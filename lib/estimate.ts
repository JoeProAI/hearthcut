import { AUTO_STOP_SECONDS, GPU_CLASSES, SANDBOX_BOOT_SEC, gpuById, modelById, modelsForJob, resolveModelPicks, stageById } from "./models";
import type { Estimate, GpuId, ModelPicks, StageId } from "./types";

export function estimateJob(
  videoDurationSec: number,
  enabledStageIds: StageId[],
  creditCapUsd: number,
  picks?: Partial<ModelPicks> | null,
): Estimate {
  const duration = Number.isFinite(videoDurationSec) && videoDurationSec > 0 ? videoDurationSec : 0;
  const uniqueStages = dedupe(enabledStageIds);
  const resolved = resolveModelPicks(picks);
  const ltxBound = uniqueStages.includes("ltx-2.5") && resolved.generator === "ltx-2.5";
  const stageLoads = uniqueStages.map((stageId) => {
    const stage = stageById(stageId);
    const timing = stageTiming(stageId, stage.modelLoadSec, stage.secondsPerOutputSecond, resolved);
    return {
      stageId,
      loadSec: timing.loadSec,
      runSec: duration * timing.secondsPerOutputSecond,
    };
  });
  const runtimeSec =
    duration === 0
      ? 0
      : roundSec(SANDBOX_BOOT_SEC + stageLoads.reduce((total, stage) => total + stage.loadSec + stage.runSec, 0));
  const modelIds = modelsForJob(uniqueStages, resolved);
  let minGpu: GpuId = "rtx-pro-6000";
  for (const modelId of modelIds) {
    const model = modelById(modelId);
    if (model && rank(model.minGpu) > rank(minGpu)) minGpu = model.minGpu;
  }
  const peakVramGb = modelIds.reduce((peak, modelId) => Math.max(peak, modelById(modelId)?.vramGb ?? 0), 0);
  const gpu =
    GPU_CLASSES.find((candidate) => rank(candidate.id) >= rank(minGpu) && candidate.vramGb >= peakVramGb) ??
    GPU_CLASSES[GPU_CLASSES.length - 1];
  const costUsd = duration === 0 ? 0 : roundMoney((runtimeSec * gpu.usdPerHourHigh) / 3600);
  const costUsdLow = duration === 0 ? 0 : roundMoney((runtimeSec * gpu.usdPerHourLow) / 3600);
  const blockers: Estimate["blockers"] = [];
  if (duration <= 0) {
    blockers.push({ code: "EMPTY_TIMELINE", message: "Add a video clip before rendering." });
  }
  if (costUsd > creditCapUsd + 1e-9) {
    blockers.push({
      code: "CREDIT_CAP",
      message: `Estimated ${costUsd.toFixed(4)} USD at the high spot rate exceeds the ${creditCapUsd.toFixed(2)} USD credit cap.`,
    });
  }
  if (runtimeSec > AUTO_STOP_SECONDS) {
    const reason = ltxBound ? " 4K LTX-2.5 is planned on the slower published wall time." : "";
    blockers.push({
      code: "AUTO_STOP_WINDOW",
      message: `Estimated runtime ${Math.ceil(runtimeSec)}s exceeds the 15-minute spot auto-stop.${reason}`,
    });
  }
  return {
    videoDurationSec: roundSec(duration),
    runtimeSec,
    costUsd,
    costUsdLow,
    gpuId: gpu.id,
    gpuLabel: gpu.label,
    gpuVramGb: gpu.vramGb,
    peakVramGb: roundSec(peakVramGb),
    usdPerSecond: gpu.usdPerSecond,
    usdPerHourLow: gpu.usdPerHourLow,
    usdPerHourHigh: gpu.usdPerHourHigh,
    blockers,
    launchAllowed: blockers.length === 0,
    stageLoads,
  };
}

export function dedupe(ids: StageId[]): StageId[] {
  const seen = new Set<StageId>();
  const ordered: StageId[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    ordered.push(id);
  }
  return ordered;
}

function stageTiming(stageId: StageId, loadSec: number, secondsPerOutputSecond: number, picks: ModelPicks) {
  if (stageId === "ltx-2.5" && picks.generator !== "ltx-2.5") {
    return { loadSec: 90, secondsPerOutputSecond: 8 };
  }
  return { loadSec, secondsPerOutputSecond };
}

function rank(id: GpuId): number {
  return GPU_CLASSES.findIndex((gpu) => gpu.id === id);
}

function roundSec(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function roundMoney(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function gpuForEstimate(id: GpuId) {
  return gpuById(id);
}
