import { mkdir } from "node:fs/promises";
import { NextResponse } from "next/server";
import { commitLiveJob, refundLiveJob, reserveOwnerRun } from "@/lib/billing-store";
import { allowBurst } from "@/lib/limits";
import { assembleDryRun, ffmpegAvailable } from "@/lib/song-assemble";
import { materializeSongAudio, publishSongExports, releaseSongAudio, songDir } from "@/lib/song-files";
import { refreshEstimate, runDrySongPipeline, runLiveSongPipeline } from "@/lib/song-orchestrator";
import { publicSongJob, saveSongJob } from "@/lib/song-store";
import { quoteSongJob, songVideoAvailability, type SongJob, type SongPipeline } from "@/lib/song-video";
import { workspaceIdFrom } from "@/lib/workspace";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function launchLive(request: Request, job: SongJob) {
  const available = songVideoAvailability();
  if (!available.live) {
    job.status = "rejected";
    job.error = "Live Song-to-Video is closed. Dry-run stays available at $0.";
    await releaseSongAudio(job);
    await saveSongJob(job);
    return NextResponse.json(publicSongJob(job), { status: 409 });
  }
  const workspace = await workspaceIdFrom(request);
  if ("error" in workspace) {
    await releaseSongAudio(job);
    await saveSongJob(job);
    return fail(workspace.error, 401);
  }
  if (!(await allowBurst("render", "song-live:" + workspace.id, 2))) {
    return fail("Wait a minute before another live song render.", 429);
  }
  if (!job.estimate.launchAllowed) {
    job.status = "rejected";
    job.error = job.estimate.blockers.map((blocker) => blocker.message).join(" ");
    await releaseSongAudio(job);
    await saveSongJob(job);
    return NextResponse.json(publicSongJob(job), { status: 422 });
  }
  const quote = quoteSongJob(job.estimate);
  const debit = workspace.owner
    ? await reserveOwnerRun(workspace, job.id, quote.label, quote.credits, 0)
    : await commitLiveJob(workspace.id, quote, job.id);
  if (!debit.ok) {
    job.status = "rejected";
    job.error = debit.error;
    await releaseSongAudio(job);
    await saveSongJob(job);
    return NextResponse.json(publicSongJob(job), { status: debit.limited ? 429 : 402 });
  }
  job.workspaceId = workspace.id;
  job.credits = debit.credits;
  job.watermark = debit.watermark;
  try {
    await runLiveSongPipeline(job);
  } catch (error) {
    await refundLiveJob(workspace.id, job.id, job.sandboxIds.length > 0);
    job.status = "failed";
    job.error = error instanceof Error ? error.message : "Live song render failed.";
    await releaseSongAudio(job);
    await saveSongJob(job);
    return NextResponse.json(publicSongJob(job), { status: 502 });
  }
  await releaseSongAudio(job);
  await saveSongJob(job);
  return NextResponse.json(publicSongJob(job));
}

export async function finishDryRun(job: SongJob, pipeline: SongPipeline, parallelism: number, creditCapUsd: number) {
  await runDrySongPipeline(job);
  const dir = songDir(job.id);
  await mkdir(dir, { recursive: true });
  try {
    if (await ffmpegAvailable()) {
      try {
        const audioPath = await materializeSongAudio(job);
        const exports = await assembleDryRun({
          jobId: job.id,
          grid: job.grid,
          pipeline,
          audioPath,
          outDir: dir,
          watermark: job.watermark,
        });
        job.exports = await publishSongExports(job, exports);
        job.preview = undefined;
      } catch (error) {
        if (error instanceof Error && /original song audio is missing/.test(error.message)) {
          job.exports = [];
          job.preview = { mode: "storyboard" };
        } else {
          throw error;
        }
      }
    } else {
      job.exports = [];
      job.preview = { mode: "storyboard" };
    }
  } catch (error) {
    if (error instanceof Error && (error.message === "FFMPEG_UNAVAILABLE" || /ENOENT/.test(error.message))) {
      job.exports = [];
      job.preview = { mode: "storyboard" };
    } else {
      job.status = "failed";
      job.error = error instanceof Error ? error.message : "Dry-run assemble failed.";
      await releaseSongAudio(job);
      await saveSongJob(job);
      return NextResponse.json(publicSongJob(job), { status: 500 });
    }
  }
  refreshEstimate(job, pipeline, parallelism, creditCapUsd);
  await releaseSongAudio(job);
  await saveSongJob(job);
  return NextResponse.json(publicSongJob(job));
}
