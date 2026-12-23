import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import { allowBurst } from "@/lib/limits";
import { getSongObject } from "@/lib/song-media";
import { applyMockKeyframes, buildCastSheet, lockShot, selectTake } from "@/lib/song-keyframes";
import { finishDryRun, launchLive } from "@/lib/song-handlers";
import { getSongJob, saveSongJob } from "@/lib/song-store";
import { estimateSongJob } from "@/lib/song-video";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 800;

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const job = await getSongJob(id);
  if (!job) return NextResponse.json({ error: "Song job not found." }, { status: 404 });
  const aspect = new URL(request.url).searchParams.get("export");
  if (aspect === "16:9" || aspect === "9:16") {
    const file = job.exports.find((item) => item.aspect === aspect);
    if (!file) return NextResponse.json({ error: "Export is not ready." }, { status: 404 });
    let bytes: Buffer | null = null;
    if (file.name) bytes = await getSongObject(job.id, file.name);
    if (!bytes) {
      try {
        bytes = await readFile(file.path);
      } catch {
        bytes = null;
      }
    }
    if (!bytes) return NextResponse.json({ error: "Export is not ready." }, { status: 404 });
    return new NextResponse(new Uint8Array(bytes), {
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
  const job = await getSongJob(id);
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
  await saveSongJob(job);
  return NextResponse.json(job);
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const job = await getSongJob(id);
  if (!job) return NextResponse.json({ error: "Song job not found." }, { status: 404 });
  const body = await request.json().catch(() => null);
  const action = body && typeof body === "object" ? (body as { action?: unknown }).action : undefined;
  if (action !== "dry-run" && action !== "live") {
    return NextResponse.json({ error: "Choose dry-run or live." }, { status: 400 });
  }
  const key = request.headers.get("x-vercel-forwarded-for") || "song-anon";
  if (!(await allowBurst("render", "song-render:" + key, 4))) {
    return NextResponse.json({ error: "Wait a minute before another song render." }, { status: 429 });
  }
  job.estimate = estimateSongJob({
    pipeline: job.pipeline,
    parallelism: job.parallelism,
    shots: job.grid.shots,
    creditCapUsd: job.creditCapUsd,
  });
  if (action === "live") return launchLive(request, job);
  return finishDryRun(job, job.pipeline, job.parallelism, job.creditCapUsd);
}
