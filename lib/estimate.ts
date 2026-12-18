import { AUTO_STOP_SECONDS, GPU_CLASSES, SANDBOX_BOOT_SEC, gpuById, modelById, stageById } from "./models";
import type { Estimate, GpuId, StageId } from "./types";

export function estimateJob(videoDurationSec: number, enabledStageIds: StageId[], creditCapUsd: number): Estimate {
  const duration = Number.isFinite(videoDurationSec) && videoDurationSec > 0 ? videoDurationSec : 0;
  const uniqueStages = dedupe(enabledStageIds);
  const stageLoads = uniqueStages.map((stageId) => {
    const stage = stageById(stageId);
    return {
      stageId,
      loadSec: stage.modelLoadSec,
      runSec: duration * stage.secondsPerOutputSecond,
    };
  });
  const runtimeSec =
    duration === 0
      ? 0
      : roundSec(SANDBOX_BOOT_SEC + stageLoads.reduce((total, stage) => total + stage.loadSec + stage.runSec, 0));
  const modelIds = new Set<string>();
  let minGpu: GpuId = "rtx-pro-6000";
  for (const stageId of uniqueStages) {
    for (const modelId of stageById(stageId).modelIds) {
      modelIds.add(modelId);
      const model = modelById(modelId);
      if (model && rank(model.minGpu) > rank(minGpu)) minGpu = model.minGpu;
    }
  }
  const peakVramGb = [...modelIds].reduce((total, modelId) => total + (modelById(modelId)?.vramGb ?? 0), 0);
  const gpu =
    GPU_CLASSES.find((candidate) => rank(candidate.id) >= rank(minGpu) && candidate.vramGb >= peakVramGb) ??
    GPU_CLASSES[GPU_CLASSES.length - 1];
  const costUsd = duration === 0 ? 0 : roundMoney(runtimeSec * gpu.usdPerSecond);
  const blockers: Estimate["blockers"] = [];
  if (duration <= 0) {
    blockers.push({ code: "EMPTY_TIMELINE", message: "Add a video clip before rendering." });
  }
  if (costUsd > creditCapUsd + 1e-9) {
    blockers.push({
      code: "CREDIT_CAP",
      message: `Estimated ${costUsd.toFixed(4)} USD exceeds the ${creditCapUsd.toFixed(2)} USD credit cap.`,
    });
  }
  if (runtimeSec > AUTO_STOP_SECONDS) {
    blockers.push({
      code: "AUTO_STOP_WINDOW",
      message: `Estimated runtime ${Math.ceil(runtimeSec)}s exceeds the 15-minute spot auto-stop.`,
    });
  }
  return {
    videoDurationSec: roundSec(duration),
    runtimeSec,
    costUsd,
    gpuId: gpu.id,
    gpuLabel: gpu.label,
    gpuVramGb: gpu.vramGb,
    peakVramGb: roundSec(peakVramGb),
    usdPerSecond: gpu.usdPerSecond,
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
