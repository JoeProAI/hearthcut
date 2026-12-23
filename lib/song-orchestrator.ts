import { readFileSync } from "node:fs";
import path from "node:path";
import {
  LaunchRejectedError,
  NonSpotSandboxError,
  assertLaunchAllowed,
  assertNoSnapshot,
  createDaytonaRunnerClient,
  runSpotJob,
  type RunnerClient,
} from "./daytona-runner";
import { resolveCreditCap } from "./cap";
import { applyMockKeyframes, buildCastSheet, consistencyGate, pickBestTakes } from "./song-keyframes";
import {
  estimateSongJob,
  sandboxCostUsd,
  shardShots,
  songSandboxSpec,
  type SongJob,
  type SongPipeline,
  type SongWorkerStatus,
} from "./song-video";

export class SongLaunchError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "SongLaunchError";
    this.status = status;
  }
}

export function planSongWorkers(job: Pick<SongJob, "grid" | "parallelism" | "id">): SongWorkerStatus[] {
  return shardShots(job.grid.shots, job.parallelism).map((shard, index) => ({
    id: `${job.id}-gpu-${index + 1}`,
    index,
    shotIds: shard.map((shot) => shot.id),
    status: "queued",
    takesDone: 0,
    takesTotal: shard.length * 3,
  }));
}

export async function runDrySongPipeline(job: SongJob): Promise<SongJob> {
  const cast = buildCastSheet(job.style, job.characterNote);
  job.grid = applyMockKeyframes(job.grid, cast);
  const gate = consistencyGate(job.grid);
  if (!gate.ok) {
    job.status = "failed";
    job.error = `Keyframe QC failed for ${gate.failed.join(", ")}.`;
    return job;
  }
  job.status = "running";
  job.workers = planSongWorkers(job).map((worker) => ({
    ...worker,
    status: "rendering",
    spot: true,
    sandboxId: `dry-${worker.id}`,
  }));
  job.grid = pickBestTakes(job.grid);
  job.workers = job.workers.map((worker) => ({
    ...worker,
    status: "done",
    takesDone: worker.takesTotal,
  }));
  job.workers = job.workers.map((worker) => ({ ...worker, status: "deleted" }));
  job.status = "succeeded";
  return job;
}

export async function runLiveSongPipeline(
  job: SongJob,
  client?: RunnerClient,
): Promise<SongJob> {
  if (!job.estimate.launchAllowed) {
    job.status = "rejected";
    job.error = job.estimate.blockers.map((blocker) => blocker.message).join(" ");
    throw new SongLaunchError(422, job.error);
  }
  const shards = shardShots(job.grid.shots, job.parallelism);
  const workerSource = readFileSync(path.join(process.cwd(), "worker", "song_render.py"), "utf8");
  const ownClient = !client;
  const runner = client ?? (await createDaytonaRunnerClient());
  const created: string[] = [];
  job.status = "running";
  job.workers = planSongWorkers(job);
  job.sandboxIds = [];
  try {
    for (let index = 0; index < shards.length; index += 1) {
      const shard = shards[index];
      const spec = songSandboxSpec(`song${job.id.replace(/-/g, "").slice(0, 10)}${index}`);
      assertNoSnapshot(spec);
      const runtimeSec = Math.min(14 * 60, Math.max(60, job.estimate.workerRuntimeSec));
      const costUsd = sandboxCostUsd(runtimeSec);
      const creditCapUsd = resolveCreditCap(Math.min(5, job.creditCapUsd));
      assertLaunchAllowed({
        costUsd,
        creditCapUsd,
        runtimeSec,
        videoDurationSec: Math.max(0.4, shard.reduce((sum, shot) => sum + shot.duration, 0)),
        spec,
      });
      if (costUsd > job.creditCapUsd) {
        throw new SongLaunchError(422, "A worker estimate exceeds the song credit cap.");
      }
      job.workers[index] = { ...job.workers[index], status: "booting" };
      const result = await runSpotJob({
        spec,
        costUsd,
        creditCapUsd,
        runtimeSec,
        videoDurationSec: Math.max(0.4, shard[0]?.duration ?? 1),
        workerSource,
        workerFile: "song_render.py",
        command: "python3 song_render.py job.json",
        jobJson: JSON.stringify({
          pipeline: job.pipeline,
          watermark: job.watermark,
          shots: shard,
          takes: 3,
        }),
        client: runner,
        onCreated: (id) => {
          created.push(id);
          job.sandboxIds.push(id);
          job.workers[index] = { ...job.workers[index], sandboxId: id, status: "rendering" };
        },
      });
      job.workers[index] = {
        ...job.workers[index],
        status: "deleted",
        takesDone: job.workers[index].takesTotal,
        spot: true,
        sandboxId: result.sandboxId,
      };
    }
    job.grid = pickBestTakes(job.grid);
    job.status = "succeeded";
    return job;
  } catch (error) {
    job.status = "failed";
    job.error = error instanceof Error ? error.message : "Song render failed.";
    job.workers = job.workers.map((worker) =>
      worker.status === "done" || worker.status === "deleted" ? worker : { ...worker, status: "failed" },
    );
    throw error;
  } finally {
    if (ownClient) await runner.close().catch(() => undefined);
    void created;
  }
}

export function refreshEstimate(job: SongJob, pipeline: SongPipeline, parallelism: number, creditCapUsd: number): SongJob {
  job.pipeline = pipeline;
  job.parallelism = parallelism;
  job.creditCapUsd = creditCapUsd;
  job.estimate = estimateSongJob({
    pipeline,
    parallelism,
    shots: job.grid.shots,
    creditCapUsd,
  });
  return job;
}

export { LaunchRejectedError, NonSpotSandboxError };
