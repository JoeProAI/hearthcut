import { mkdir, readFile, writeFile } from "node:fs/promises";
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
  type RunnerSandbox,
} from "./daytona-runner";
import { resolveCreditCap } from "./cap";
import { applyMockKeyframes, buildCastSheet, consistencyGate, pickBestTakes } from "./song-keyframes";
import { assembleFromClips, ffmpegAvailable } from "./song-assemble";
import { materializeSongAudio, publishSongExports, songDir } from "./song-files";
import {
  estimateSongJob,
  sandboxCostUsd,
  shardShots,
  songSandboxSpec,
  type SongJob,
  type SongPipeline,
  type SongShot,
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

function shardBudget(job: SongJob, shard: SongShot[]) {
  const spec = songSandboxSpec(`song${job.id.replace(/-/g, "").slice(0, 10)}${shard[0]?.index ?? 0}`);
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
  return { spec, runtimeSec, costUsd, creditCapUsd };
}

async function collectTakes(sandbox: RunnerSandbox, shard: SongShot[], dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
  for (const shot of shard) {
    for (let take = 1; take <= 3; take += 1) {
      const remote = `hearthcut/output/${shot.id}-take-${take}.mp4`;
      const bytes = await sandbox.download(remote);
      if (bytes.byteLength < 32) throw new Error(`Missing take ${remote}`);
      await writeFile(path.join(dir, `${shot.id}-take-${take}.mp4`), bytes);
    }
  }
}

async function assembleLiveJob(job: SongJob, client: RunnerClient): Promise<void> {
  const dir = songDir(job.id);
  const audioPath = await materializeSongAudio(job);
  const clips = job.grid.shots.map((shot) => path.join(dir, `${shot.id}-take-${shot.selectedTake + 1}.mp4`));
  for (const clip of clips) {
    const bytes = await readFile(clip).catch(() => null);
    if (!bytes?.byteLength) throw new Error("A rendered take is missing, so the song cannot be assembled.");
  }
  if (await ffmpegAvailable()) {
    const files = await assembleFromClips({
      clips,
      audioPath,
      outDir: dir,
      pipeline: job.pipeline,
      watermark: job.watermark,
    });
    job.exports = await publishSongExports(job, files);
    return;
  }
  const workerSource = readFileSync(path.join(process.cwd(), "worker", "song_assemble.py"), "utf8");
  const spec = songSandboxSpec(`songasm${job.id.replace(/-/g, "").slice(0, 10)}`);
  const runtimeSec = Math.min(14 * 60, 180);
  const costUsd = sandboxCostUsd(runtimeSec);
  const creditCapUsd = resolveCreditCap(Math.min(5, job.creditCapUsd));
  const extraFiles = [
    { remotePath: "hearthcut/audio.bin", bytes: new Uint8Array(await readFile(audioPath)) },
    ...(await Promise.all(
      clips.map(async (clip, index) => ({
        remotePath: `hearthcut/clip-${index}.mp4`,
        bytes: new Uint8Array(await readFile(clip)),
      })),
    )),
  ];
  const downloaded: Record<string, Uint8Array> = {};
  await runSpotJob({
    spec,
    costUsd,
    creditCapUsd,
    runtimeSec,
    videoDurationSec: Math.max(0.4, job.grid.durationSec),
    workerSource,
    workerFile: "song_assemble.py",
    command: "python3 song_assemble.py job.json",
    extraFiles,
    jobJson: JSON.stringify({
      pipeline: job.pipeline,
      audio: "audio.bin",
      clips: clips.map((_, index) => `clip-${index}.mp4`),
      hybrid: job.pipeline === "hybrid",
    }),
    client,
    beforeCleanup: async (sandbox) => {
      downloaded.master = await sandbox.download("hearthcut/output/master-16x9.mp4");
      downloaded.vertical = await sandbox.download("hearthcut/output/master-9x16.mp4");
    },
  });
  await mkdir(dir, { recursive: true });
  const master = path.join(dir, "master-16x9.mp4");
  const vertical = path.join(dir, "master-9x16.mp4");
  await writeFile(master, downloaded.master);
  await writeFile(vertical, downloaded.vertical);
  job.exports = await publishSongExports(job, [
    { aspect: "16:9", path: master },
    { aspect: "9:16", path: vertical },
  ]);
}

export async function runLiveSongPipeline(job: SongJob, client?: RunnerClient): Promise<SongJob> {
  if (!job.estimate.launchAllowed) {
    job.status = "rejected";
    job.error = job.estimate.blockers.map((blocker) => blocker.message).join(" ");
    throw new SongLaunchError(422, job.error);
  }
  const shards = shardShots(job.grid.shots, job.parallelism);
  const budgets = shards.map((shard) => shardBudget(job, shard));
  const aggregate = budgets.reduce((sum, budget) => sum + budget.costUsd, 0);
  if (aggregate > job.creditCapUsd + 1e-9) {
    throw new SongLaunchError(422, "The parallel worker estimate exceeds the song credit cap.");
  }
  const workerSource = readFileSync(path.join(process.cwd(), "worker", "song_render.py"), "utf8");
  const ownClient = !client;
  const runner = client ?? (await createDaytonaRunnerClient());
  const dir = songDir(job.id);
  job.status = "running";
  job.workers = planSongWorkers(job);
  job.sandboxIds = [];
  try {
    const settled = await Promise.allSettled(
      shards.map(async (shard, index) => {
        const budget = budgets[index];
        job.workers[index] = { ...job.workers[index], status: "booting" };
        const result = await runSpotJob({
          spec: { ...budget.spec, name: `song${job.id.replace(/-/g, "").slice(0, 10)}${index}` },
          costUsd: budget.costUsd,
          creditCapUsd: budget.creditCapUsd,
          runtimeSec: budget.runtimeSec,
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
            job.sandboxIds.push(id);
            job.workers[index] = { ...job.workers[index], sandboxId: id, status: "rendering" };
          },
          beforeCleanup: async (sandbox) => {
            await collectTakes(sandbox, shard, dir);
          },
        });
        job.workers[index] = {
          ...job.workers[index],
          status: "deleted",
          takesDone: job.workers[index].takesTotal,
          spot: true,
          sandboxId: result.sandboxId,
        };
        return result;
      }),
    );
    const failed = settled.find((item) => item.status === "rejected");
    if (failed && failed.status === "rejected") {
      throw failed.reason;
    }
    job.grid = pickBestTakes(job.grid);
    await assembleLiveJob(job, runner);
    if (job.exports.length !== 2) throw new Error("Live song render finished without both exports.");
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
