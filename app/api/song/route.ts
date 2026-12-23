import { mkdir } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { watermarkEnabled } from "@/lib/crew";
import { analyzeDemoSong, analyzeSongBytes, fetchSunoAudio, readUpload, writeDemoWav } from "@/lib/song-audio";
import { assembleDryRun } from "@/lib/song-assemble";
import { applyMockKeyframes, buildCastSheet, consistencyGate } from "@/lib/song-keyframes";
import { planSongWorkers, refreshEstimate, runDrySongPipeline, runLiveSongPipeline } from "@/lib/song-orchestrator";
import { saveSongJob } from "@/lib/song-store";
import {
  clampParallelism,
  estimateSongJob,
  isPipeline,
  resolveSongCap,
  songVideoAvailability,
  type SongAspect,
  type SongJob,
  type SongPipeline,
} from "@/lib/song-video";
import { workspaceIdFrom } from "@/lib/workspace";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 800;

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export function GET() {
  return NextResponse.json(songVideoAvailability());
}

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") || "";
  try {
    if (contentType.startsWith("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("audio");
      if (!(file instanceof Blob)) return fail("Attach an MP3, WAV or M4A file.");
      const bytes = await readUpload(file);
      return planFromBytes(request, bytes, {
        mode: String(form.get("action") || form.get("mode") || "plan"),
        pipeline: String(form.get("pipeline") || "fast"),
        parallelism: form.get("parallelism"),
        creditCapUsd: Number(form.get("creditCapUsd")),
        style: String(form.get("style") || ""),
        characterNote: String(form.get("characterNote") || ""),
        source: { kind: "upload", label: "name" in file && typeof file.name === "string" ? file.name : "upload" },
        audioBytes: bytes,
      });
    }
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return fail("Song body must be JSON.");
    const record = body as Record<string, unknown>;
    if (record.demo === true || record.source === "demo") {
      const grid = analyzeDemoSong({
        style: typeof record.style === "string" ? record.style : "",
        hybrid: record.pipeline === "hybrid",
      });
      return finishPlan(request, grid, record, { kind: "demo", label: "Studio demo click track" }, null);
    }
    if (typeof record.sunoUrl === "string" && record.sunoUrl.trim()) {
      const fetched = await fetchSunoAudio(record.sunoUrl.trim());
      const grid = await analyzeSongBytes(fetched.bytes, {
        style: typeof record.style === "string" ? record.style : "",
        hybrid: record.pipeline === "hybrid",
        label: "suno-track",
      });
      return finishPlan(request, grid, record, { kind: "suno", label: fetched.label }, fetched.bytes);
    }
    if (typeof record.audioBase64 === "string") {
      const bytes = Uint8Array.from(Buffer.from(record.audioBase64, "base64"));
      const grid = await analyzeSongBytes(bytes, {
        style: typeof record.style === "string" ? record.style : "",
        hybrid: record.pipeline === "hybrid",
        label: typeof record.filename === "string" ? record.filename : "upload.wav",
      });
      return finishPlan(request, grid, record, { kind: "upload", label: "upload" }, bytes);
    }
    return fail("Upload audio, paste a Suno URL, or start the demo track.");
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Song analysis failed.", 400);
  }
}

async function planFromBytes(
  request: Request,
  bytes: Uint8Array,
  input: {
    mode: string;
    pipeline: string;
    parallelism: unknown;
    creditCapUsd: number;
    style: string;
    characterNote: string;
    source: SongJob["source"];
    audioBytes: Uint8Array;
  },
) {
  const grid = await analyzeSongBytes(bytes, { style: input.style, hybrid: input.pipeline === "hybrid", label: input.source.label });
  return finishPlan(
    request,
    grid,
    {
      mode: input.mode,
      action: input.mode,
      pipeline: input.pipeline,
      parallelism: input.parallelism,
      creditCapUsd: input.creditCapUsd,
      style: input.style,
      characterNote: input.characterNote,
    },
    input.source,
    input.audioBytes,
  );
}

async function finishPlan(
  request: Request,
  grid: SongJob["grid"],
  record: Record<string, unknown>,
  source: SongJob["source"],
  audioBytes: Uint8Array | null,
) {
  const pipeline: SongPipeline = isPipeline(record.pipeline) ? record.pipeline : "fast";
  const parallelism = clampParallelism(record.parallelism);
  const creditCapUsd = resolveSongCap(typeof record.creditCapUsd === "number" ? record.creditCapUsd : Number(record.creditCapUsd));
  const style = typeof record.style === "string" ? record.style.slice(0, 500) : "";
  const characterNote = typeof record.characterNote === "string" ? record.characterNote.slice(0, 240) : "";
  const mode = record.mode === "live" ? "live" : "dry-run";
  const aspects: SongAspect[] = ["16:9", "9:16"];
  const planned = pipeline === "hybrid" ? { ...grid, shots: grid.shots.map((shot) => ({ ...shot, hero: shot.section === "chorus" || shot.section === "drop" })) } : grid;
  const estimate = estimateSongJob({ pipeline, parallelism, shots: planned.shots, creditCapUsd });
  const job: SongJob = {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    mode,
    status: "planned",
    pipeline,
    parallelism,
    creditCapUsd,
    watermark: watermarkEnabled(),
    aspects,
    style,
    characterNote,
    source,
    grid: planned,
    estimate,
    workers: [],
    polish: {
      bestTake: true,
      seedvr2: pipeline === "hybrid",
      rife: pipeline === "hybrid",
      lut: "studio-film",
      grain: "35mm",
      loudnorm: true,
    },
    exports: [],
    sandboxIds: [],
  };
  const cast = buildCastSheet(style, characterNote);
  job.grid = applyMockKeyframes(job.grid, cast);
  const gate = consistencyGate(job.grid);
  if (!gate.ok) return fail(`Keyframe QC failed for ${gate.failed.join(", ")}.`, 422);
  job.status = "keyframes";
  job.workers = planSongWorkers(job);

  const action = record.action === "live" || record.action === "dry-run" ? record.action : "plan";
  if (action === "plan") {
    saveSongJob(job);
    return NextResponse.json(job);
  }

  if (action === "live" || mode === "live") {
    const available = songVideoAvailability();
    if (!available.live) {
      job.status = "rejected";
      job.error = "Live Song-to-Video is closed. Dry-run stays available at $0.";
      saveSongJob(job);
      return NextResponse.json(job, { status: 409 });
    }
    const workspace = await workspaceIdFrom(request);
    if ("error" in workspace) return fail(workspace.error, 401);
    if (!estimate.launchAllowed) {
      job.status = "rejected";
      job.error = estimate.blockers.map((blocker) => blocker.message).join(" ");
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
  if (audioBytes) {
    const { writeFile } = await import("node:fs/promises");
    await writeFile(audioPath, audioBytes);
  } else {
    await writeDemoWav(audioPath, job.grid.durationSec, job.grid.bpm);
  }
  try {
    const exports = await assembleDryRun({
      jobId: job.id,
      grid: job.grid,
      pipeline,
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
  refreshEstimate(job, pipeline, parallelism, creditCapUsd);
  saveSongJob(job);
  return NextResponse.json(job);
}
