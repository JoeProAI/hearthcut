import { NextResponse } from "next/server";
import { watermarkEnabled } from "@/lib/crew";
import { allowBurst } from "@/lib/limits";
import { storage } from "@/lib/media";
import { workspaceIdFrom } from "@/lib/workspace";
import { analyzeDemoSong, analyzeSongBytes, planFromAnalysis, readUpload } from "@/lib/song-audio";
import { analysisFromSamples, decodeWav, isSongAnalysis } from "@/lib/song-decode";
import { retainSongAudio } from "@/lib/song-files";
import { finishDryRun, launchLive } from "@/lib/song-handlers";
import { applyMockKeyframes, buildCastSheet, consistencyGate } from "@/lib/song-keyframes";
import { getSongObject } from "@/lib/song-media";
import { planSongWorkers } from "@/lib/song-orchestrator";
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

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 800;

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const MEDIA_NAME = /^[a-f0-9-]{36}\.(mp3|wav|m4a)$/;

async function readIntakeAudio(request: Request, name: string): Promise<Uint8Array | null> {
  if (!MEDIA_NAME.test(name) || !process.env.STUDIO_BUCKET) return null;
  const owners = ["song-intake"];
  const workspace = await workspaceIdFrom(request);
  if ("id" in workspace) owners.unshift(workspace.id);
  for (const owner of owners) {
    try {
      return new Uint8Array(await storage(owner).read(name));
    } catch {
      /* Try the anonymous intake namespace after the signed-in workspace. */
    }
  }
  return null;
}

function burstKey(request: Request) {
  return request.headers.get("x-vercel-forwarded-for") || request.headers.get("x-forwarded-for") || "song-anon";
}

export function GET() {
  return NextResponse.json(songVideoAvailability());
}

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") || "";
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 4.5 * 1024 * 1024) {
    return fail("This request is over the 4.5 MB upload limit. Decode the song in the browser or upload it to studio storage.", 413);
  }
  if (!(await allowBurst("render", "song-plan:" + burstKey(request), 8))) {
    return fail("Wait a minute before analyzing another song.", 429);
  }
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
    if (isSongAnalysis(record.analysis)) {
      const grid = planFromAnalysis(record.analysis, {
        style: typeof record.style === "string" ? record.style : "",
        hybrid: record.pipeline === "hybrid",
      });
      let audioBytes: Uint8Array | null = null;
      if (typeof record.audioName === "string" && typeof record.audioJobId === "string") {
        const stored = await getSongObject(record.audioJobId, record.audioName);
        if (stored) audioBytes = new Uint8Array(stored);
      } else if (typeof record.audioName === "string") {
        audioBytes = await readIntakeAudio(request, record.audioName);
      }
      if (!audioBytes && typeof record.audioBase64 === "string") {
        const inline = Uint8Array.from(Buffer.from(record.audioBase64, "base64"));
        if (inline.byteLength > 3 * 1024 * 1024) return fail("Decode large songs in the browser and upload them to studio storage.", 413);
        if (inline.byteLength >= 64) audioBytes = inline;
      }
      const sourceKind = record.source === "suno" ? "suno" : "upload";
      return finishPlan(
        request,
        grid,
        record,
        { kind: sourceKind, label: typeof record.label === "string" ? record.label : sourceKind },
        audioBytes,
        typeof record.audioName === "string" ? record.audioName : undefined,
      );
    }
    if (typeof record.audioBase64 === "string") {
      const bytes = Uint8Array.from(Buffer.from(record.audioBase64, "base64"));
      if (bytes.byteLength > 4 * 1024 * 1024) return fail("Decode large songs in the browser before planning.", 413);
      const grid = String.fromCharCode(bytes[0] ?? 0, bytes[1] ?? 0, bytes[2] ?? 0, bytes[3] ?? 0) === "RIFF"
        ? planFromAnalysis(analysisFromSamples(decodeWav(bytes).samples, decodeWav(bytes).sampleRate), {
            style: typeof record.style === "string" ? record.style : "",
            hybrid: record.pipeline === "hybrid",
          })
        : await analyzeSongBytes(bytes, {
            style: typeof record.style === "string" ? record.style : "",
            hybrid: record.pipeline === "hybrid",
          });
      return finishPlan(request, grid, record, { kind: "upload", label: "upload" }, bytes);
    }
    if (typeof record.sunoUrl === "string" && record.sunoUrl.trim()) {
      return fail("Import the Suno track first, then decode it in the browser.", 400);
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
  audioName?: string,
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
    audioName,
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
  if (audioBytes) {
    const label = source.label.toLowerCase();
    const filename = label.endsWith(".wav") || label.endsWith(".m4a") || label.endsWith(".mp3")
      ? label
      : source.kind === "upload"
        ? "upload.mp3"
        : "suno.mp3";
    await retainSongAudio(job, audioBytes, filename);
  }

  const action = record.action === "live" || record.action === "dry-run" ? record.action : "plan";
  if (action === "plan") {
    await saveSongJob(job);
    return NextResponse.json(job);
  }

  if (action === "live" || mode === "live") {
    return launchLive(request, job);
  }

  return finishDryRun(job, pipeline, parallelism, creditCapUsd);
}
