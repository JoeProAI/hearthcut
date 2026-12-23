import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { writeDemoWav } from "@/lib/song-audio";
import { assembleDryRun } from "@/lib/song-assemble";
import { applyMockKeyframes, buildCastSheet, lockShot, selectTake } from "@/lib/song-keyframes";
import { runDrySongPipeline, runLiveSongPipeline } from "@/lib/song-orchestrator";
import { getSongJob, saveSongJob } from "@/lib/song-store";
import { estimateSongJob, songVideoAvailability } from "@/lib/song-video";
import { workspaceIdFrom } from "@/lib/workspace";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const job = getSongJob(id);
  if (!job) return NextResponse.json({ error: "Song job not found." }, { status: 404 });
  const aspect = new URL(request.url).searchParams.get("export");
  if (aspect === "16:9" || aspect === "9:16") {
    const file = job.exports.find((item) => item.aspect === aspect);
    if (!file) return NextResponse.json({ error: "Export is not ready." }, { status: 404 });
    const bytes = await readFile(file.path);
    return new NextResponse(bytes, {
      headers: {
        "content-type": "video/mp4",
        "cache-control": "private, no-store",
        "content-disposition": `inline; filename="song-${aspect.replace(":", "x")}.mp4"`,
      },
    });
  }
  return NextResponse.json(job);
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const job = getSongJob(id);
  if (!job) return NextResponse.json({ error: "Song job not found." }, { status: 404 });
  if (job.status === "running") return NextResponse.json({ error: "Wait until the current pass finishes." }, { status: 409 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Patch body must be JSON." }, { status: 400 });
  const record = body as { shotId?: unknown; locked?: unknown; take?: unknown; regenerate?: unknown };
  if (typeof record.shotId !== "string") return NextResponse.json({ error: "Choose a shot." }, { status: 400 });
  if (typeof record.locked === "boolean") job.grid = lockShot(job.grid, record.shotId, record.locked);
  if (typeof record.take === "number") job.grid = selectTake(job.grid, record.shotId, record.take);
  if (record.regenerate === true) {
    const shot = job.grid.shots.find((item) => item.id === record.shotId);
    if (shot?.locked) return NextResponse.json({ error: "Unlock the shot before regenerating." }, { status: 409 });
    job.grid = applyMockKeyframes(job.grid, buildCastSheet(job.style, job.characterNote), record.shotId);
  }
  job.estimate = estimateSongJob({
    pipeline: job.pipeline,
    parallelism: job.parallelism,
    shots: job.grid.shots,
    creditCapUsd: job.creditCapUsd,
  });
  saveSongJob(job);
  return NextResponse.json(job);
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const job = getSongJob(id);
  if (!job) return NextResponse.json({ error: "Song job not found." }, { status: 404 });
  const body = await request.json().catch(() => null);
  const action = body && typeof body === "object" ? (body as { action?: unknown }).action : undefined;
  if (action !== "dry-run" && action !== "live") {
    return NextResponse.json({ error: "Choose dry-run or live." }, { status: 400 });
  }
  job.estimate = estimateSongJob({
    pipeline: job.pipeline,
    parallelism: job.parallelism,
    shots: job.grid.shots,
    creditCapUsd: job.creditCapUsd,
  });
  if (action === "live") {
    if (!songVideoAvailability().live) {
      job.status = "rejected";
      job.error = "Live Song-to-Video is closed. Dry-run stays available at $0.";
      saveSongJob(job);
      return NextResponse.json(job, { status: 409 });
    }
    const workspace = await workspaceIdFrom(request);
    if ("error" in workspace) return NextResponse.json({ error: workspace.error }, { status: 401 });
    if (!job.estimate.launchAllowed) {
      job.status = "rejected";
      job.error = job.estimate.blockers.map((blocker) => blocker.message).join(" ");
      saveSongJob(job);
      return NextResponse.json(job, { status: 422 });
    }
    try {
      await runLiveSongPipeline(job);
    } catch (error) {
      job.status = "failed";
      job.error = error instanceof Error ? error.message : "Live song render failed.";
      saveSongJob(job);
      return NextResponse.json(job, { status: 502 });
    }
    saveSongJob(job);
    return NextResponse.json(job);
  }
  await runDrySongPipeline(job);
  const dir = path.join("/tmp", "studio-song", job.id);
  await mkdir(dir, { recursive: true });
  const audioPath = path.join(dir, "source.wav");
  await writeDemoWav(audioPath, job.grid.durationSec, job.grid.bpm);
  try {
    const exports = await assembleDryRun({
      jobId: job.id,
      grid: job.grid,
      pipeline: job.pipeline,
      audioPath,
      outDir: dir,
      watermark: job.watermark,
    });
    job.exports = exports.map((item) => ({
      ...item,
      url: `/api/song/${job.id}?export=${encodeURIComponent(item.aspect)}`,
    }));
  } catch (error) {
    job.status = "failed";
    job.error = error instanceof Error ? error.message : "Dry-run assemble failed.";
    saveSongJob(job);
    return NextResponse.json(job, { status: 500 });
  }
  saveSongJob(job);
  return NextResponse.json(job);
}
