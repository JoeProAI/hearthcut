import { readFile } from "node:fs/promises";
import { storage } from "./media";
import { GPU_CLASSES, DEFAULT_GPU_IMAGE } from "./models";
import { serverCreditCap } from "./cap";
import { runStudioJob } from "./warm-worker";
import { randomInt } from "node:crypto";
import type { MusicRequest } from "./music-request";
export function aceReady() {
  return !!(
    process.env.VERCEL_ENV === "preview" &&
    process.env.DAYTONA_API_KEY &&
    process.env.DAYTONA_WEIGHT_VOLUME_ID &&
    process.env.STUDIO_BUCKET &&
    process.env.AWS_ACCESS_KEY_ID &&
    process.env.AWS_SECRET_ACCESS_KEY &&
    process.env.STUDIO_ACE_VERIFIED === "true"
  );
}
export async function renderMusic(workspace: string, req: MusicRequest) {
  const gpu = GPU_CLASSES.find((g) => g.id === "rtx-pro-6000")!;
  const store = storage(workspace),
    name = crypto.randomUUID() + ".wav";
  const started = Date.now();
  const { result } = await runStudioJob(
    workspace,
    {
      workerSource: await readFile(process.cwd() + "/worker/ace.py", "utf8"),
      jobJson: JSON.stringify({ ...req, seed: randomInt(1, 2147483647), put: await store.put(name) }),
      spec: {
        image: DEFAULT_GPU_IMAGE,
        spot: true,
        autoStopInterval: 15,
        ttlMinutes: 15,
        autoDeleteInterval: 0,
        ephemeral: true,
        public: false,
        language: "python",
        labels: { app: "studio", purpose: "music" },
        envVars: {},
        resources: {
          gpu: 1,
          gpuType: gpu.daytonaGpuType,
          cpu: gpu.cpu,
          memoryGiB: gpu.memoryGiB,
          diskGiB: gpu.diskGiB,
        },
      },
      costUsd: gpu.usdPerSecond * 900,
      creditCapUsd: serverCreditCap(),
      runtimeSec: 430,
      videoDurationSec: req.seconds,
    },
    0,
  );
  const report = result.workerResult as { complete?: boolean; renderSec?: number } | null;
  if (!report?.complete || !(await store.exists(name, 16 * 1024 * 1024))) throw Error("Missing score");
  return { url: await store.get(name), name, renderSec: report.renderSec, elapsedMs: Date.now() - started };
}
