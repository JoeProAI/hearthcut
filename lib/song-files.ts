import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { writeDemoWav } from "./song-audio";
import { deleteSongIntake, deleteSongObject, getSongObject, putSongObject } from "./song-media";
import type { SongJob } from "./song-video";

export function songDir(jobId: string): string {
  return path.join("/tmp", "studio-song", jobId);
}

export async function retainSongAudio(job: SongJob, bytes: Uint8Array, filename: string): Promise<void> {
  const dir = songDir(job.id);
  await mkdir(dir, { recursive: true });
  const local = path.join(dir, "source.bin");
  await writeFile(local, bytes);
  const ext = filename.toLowerCase().endsWith(".wav") ? "wav" : filename.toLowerCase().endsWith(".m4a") ? "m4a" : "mp3";
  const name = crypto.randomUUID() + "." + ext;
  await putSongObject(job.id, name, Buffer.from(bytes), ext === "wav" ? "audio/wav" : ext === "m4a" ? "audio/mp4" : "audio/mpeg");
  job.audioName = name;
}

export async function materializeSongAudio(job: SongJob): Promise<string> {
  const dir = songDir(job.id);
  await mkdir(dir, { recursive: true });
  const local = path.join(dir, "source.bin");
  try {
    await readFile(local);
    return local;
  } catch {
    /* Fall through to shared storage or the demo click track. */
  }
  if (job.audioName) {
    const stored = await getSongObject(job.id, job.audioName);
    if (stored) {
      await writeFile(local, stored);
      return local;
    }
  }
  if (job.source.kind !== "demo") {
    throw new Error("The original song audio is missing. Analyze the track again.");
  }
  const wav = path.join(dir, "source.wav");
  await writeDemoWav(wav, job.grid.durationSec, job.grid.bpm);
  return wav;
}

export async function publishSongExports(
  job: SongJob,
  files: { aspect: "16:9" | "9:16"; path: string }[],
): Promise<SongJob["exports"]> {
  const published: SongJob["exports"] = [];
  for (const file of files) {
    const bytes = await readFile(file.path);
    const name = crypto.randomUUID() + ".mp4";
    await putSongObject(job.id, name, bytes, "video/mp4");
    published.push({
      aspect: file.aspect,
      path: file.path,
      name,
      url: `/api/song/${job.id}?export=${encodeURIComponent(file.aspect)}`,
    });
  }
  return published;
}

export async function cleanupSongIntermediates(jobId: string): Promise<void> {
  const dir = songDir(jobId);
  await rm(path.join(dir, "shots.txt"), { force: true });
}

export async function releaseSongAudio(job: SongJob): Promise<void> {
  const dir = songDir(job.id);
  await rm(path.join(dir, "source.bin"), { force: true });
  await rm(path.join(dir, "source.wav"), { force: true });
  if (job.audioName) {
    await deleteSongObject(job.id, job.audioName);
    job.audioName = undefined;
  }
  if (job.ownerId && job.intakeName) {
    await deleteSongIntake(job.ownerId, job.intakeName);
    job.intakeName = undefined;
  }
}
