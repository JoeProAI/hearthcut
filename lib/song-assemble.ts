import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { BeatGrid, SongAspect, SongPipeline } from "./song-video";

export function ffmpegAvailable(): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn("ffmpeg", ["-version"], { stdio: "ignore" });
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
  });
}

export async function assembleDryRun(opts: {
  jobId: string;
  grid: BeatGrid;
  pipeline: SongPipeline;
  audioPath: string;
  outDir: string;
  watermark: boolean;
}): Promise<{ aspect: SongAspect; path: string }[]> {
  if (!(await ffmpegAvailable())) {
    throw new Error("FFMPEG_UNAVAILABLE");
  }
  await mkdir(opts.outDir, { recursive: true });
  const listPath = path.join(opts.outDir, "shots.txt");
  const clips: string[] = [];
  for (const shot of opts.grid.shots) {
    const clip = path.join(opts.outDir, `${shot.id}.mp4`);
    const color = colorFor(shot.index, shot.section);
    await ffmpeg([
      "-f",
      "lavfi",
      "-i",
      `color=c=${color}:s=1280x720:d=${Math.max(0.4, shot.duration)}:r=24`,
      "-vf",
      opts.pipeline === "hybrid"
        ? "eq=contrast=1.08:saturation=1.06,noise=alls=6:allf=t,format=yuv420p"
        : "eq=contrast=1.04:saturation=1.02,format=yuv420p",
      "-an",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      clip,
    ]);
    clips.push(clip);
  }
  return assembleFromClips({
    clips,
    audioPath: opts.audioPath,
    outDir: opts.outDir,
    pipeline: opts.pipeline,
    watermark: opts.watermark,
    listPath,
  });
}

export async function assembleFromClips(opts: {
  clips: string[];
  audioPath: string;
  outDir: string;
  pipeline: SongPipeline;
  watermark: boolean;
  listPath?: string;
}): Promise<{ aspect: SongAspect; path: string }[]> {
  if (!(await ffmpegAvailable())) throw new Error("FFMPEG_UNAVAILABLE");
  await mkdir(opts.outDir, { recursive: true });
  const listPath = opts.listPath ?? path.join(opts.outDir, "shots.txt");
  await writeFile(listPath, opts.clips.map((clip) => `file '${clip.replaceAll("'", "'\\''")}'`).join("\n"));
  const master = path.join(opts.outDir, "master-16x9.mp4");
  const mark = opts.watermark ? ",drawtext=text='studio.dollargif.com':x=w-tw-24:y=h-th-18:fontsize=18:fontcolor=white@0.7" : "";
  const grade =
    opts.pipeline === "hybrid"
      ? "eq=contrast=1.08:saturation=1.05,noise=alls=5:allf=t"
      : "eq=contrast=1.04:saturation=1.02";
  await ffmpeg([
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    listPath,
    "-i",
    opts.audioPath,
    "-filter_complex",
    `[0:v]scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,fps=24,${grade}${mark}[v];[1:a]loudnorm=I=-14:LRA=11:TP=-1.5[a]`,
    "-map",
    "[v]",
    "-map",
    "[a]",
    "-c:v",
    "libx264",
    "-c:a",
    "aac",
    "-shortest",
    "-movflags",
    "+faststart",
    master,
  ]);
  const vertical = path.join(opts.outDir, "master-9x16.mp4");
  await ffmpeg([
    "-i",
    master,
    "-vf",
    "scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280",
    "-c:v",
    "libx264",
    "-c:a",
    "copy",
    "-movflags",
    "+faststart",
    vertical,
  ]);
  return [
    { aspect: "16:9", path: master },
    { aspect: "9:16", path: vertical },
  ];
}

function colorFor(index: number, section: string): string {
  const palette: Record<string, string> = {
    intro: "0x1424b8",
    verse: "0x1b3a6b",
    chorus: "0x9a3412",
    drop: "0x7f1d1d",
    outro: "0x0f172a",
  };
  return palette[section] ?? (index % 2 ? "0x1e293b" : "0x172554");
}

function ffmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", ["-nostdin", "-loglevel", "error", "-y", ...args], {
      stdio: ["ignore", "ignore", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) reject(new Error(stderr.slice(-500) || "FFmpeg assemble failed."));
      else resolve();
    });
  });
}
