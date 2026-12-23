import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { detectBeats } from "./beats";
import { demoClickTrack, estimateBpm, planBeatGrid } from "./beat-grid";
import { MAX_AUDIO_BYTES, MAX_SONG_SEC, MIN_SONG_SEC, type BeatGrid } from "./song-video";

const SUNO_HOSTS = new Set([
  "suno.com",
  "www.suno.com",
  "cdn1.suno.ai",
  "cdn2.suno.ai",
  "audiopipe.suno.ai",
  "studio-api.prod.suno.com",
]);

export function allowedSunoUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    if (!SUNO_HOSTS.has(url.hostname)) return null;
    return url;
  } catch {
    return null;
  }
}

export async function fetchSunoAudio(value: string): Promise<{ bytes: Uint8Array; label: string }> {
  const start = allowedSunoUrl(value);
  if (!start) throw new Error("Paste a https Suno song or CDN URL.");
  let current = start;
  for (let hop = 0; hop < 4; hop += 1) {
    const response = await fetch(current, {
      method: "GET",
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
      headers: { Accept: "audio/*,application/json" },
    });
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get("location");
      if (!next) throw new Error("Suno redirected without a location.");
      const resolved = allowedSunoUrl(new URL(next, current).toString());
      if (!resolved) throw new Error("Suno redirected off the allowlist.");
      current = resolved;
      continue;
    }
    if (!response.ok) throw new Error("Could not download that Suno track.");
    const length = Number(response.headers.get("content-length") || 0);
    if (length > MAX_AUDIO_BYTES) throw new Error("Suno audio is larger than 25 MB.");
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > MAX_AUDIO_BYTES) throw new Error("Suno audio is larger than 25 MB.");
    if (bytes.byteLength < 64) throw new Error("Suno returned an empty audio body.");
    return { bytes, label: current.hostname };
  }
  throw new Error("Too many Suno redirects.");
}

export async function decodeAudio(bytes: Uint8Array, hint = "track.bin"): Promise<{ samples: Float32Array; sampleRate: number; durationSec: number }> {
  const dir = await mkdtemp(path.join(tmpdir(), "song-audio-"));
  const source = path.join(dir, hint.replace(/[^a-zA-Z0-9._-]/g, "") || "track.bin");
  try {
    await writeFile(source, bytes);
    const pcm = await ffmpegPcm(source);
    const copy = new Uint8Array(pcm.byteLength - (pcm.byteLength % 4));
    copy.set(pcm.subarray(0, copy.byteLength));
    const samples = new Float32Array(copy.buffer);
    const sampleRate = 22050;
    const durationSec = samples.length / sampleRate;
    if (durationSec < MIN_SONG_SEC) throw new Error(`Songs need at least ${MIN_SONG_SEC} seconds.`);
    if (durationSec > MAX_SONG_SEC) throw new Error(`Songs can be up to ${MAX_SONG_SEC} seconds.`);
    return { samples, sampleRate, durationSec };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function ffmpegPcm(source: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      "ffmpeg",
      ["-nostdin", "-loglevel", "error", "-i", source, "-ac", "1", "-ar", "22050", "-f", "f32le", "pipe:1"],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    const chunks: Buffer[] = [];
    let size = 0;
    child.stdout.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_AUDIO_BYTES * 4) {
        child.kill("SIGKILL");
        reject(new Error("Decoded audio is too large."));
        return;
      }
      chunks.push(chunk);
    });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) reject(new Error(stderr.slice(-400) || "FFmpeg could not decode that audio."));
      else resolve(Buffer.concat(chunks));
    });
  });
}

export async function writeDemoWav(target: string, durationSec = 32, bpm = 120): Promise<void> {
  const samples = demoClickTrack(durationSec, bpm, 22050);
  const dataSize = samples.length * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(22050, 24);
  buffer.writeUInt32LE(22050 * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataSize, 40);
  for (let index = 0; index < samples.length; index += 1) {
    buffer.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(samples[index] * 32767))), 44 + index * 2);
  }
  await writeFile(target, buffer);
}

export async function analyzeSongBytes(
  bytes: Uint8Array,
  options: { style?: string; hybrid?: boolean; label?: string } = {},
): Promise<BeatGrid> {
  const decoded = await decodeAudio(bytes, options.label ?? "track.bin");
  const beats = detectBeats(decoded.samples, decoded.sampleRate);
  return planBeatGrid({
    samples: decoded.samples,
    sampleRate: decoded.sampleRate,
    beats,
    durationSec: decoded.durationSec,
    bpmHint: estimateBpm(beats),
    style: options.style,
    hybrid: options.hybrid,
  });
}

export function analyzeDemoSong(options: { style?: string; hybrid?: boolean; durationSec?: number; bpm?: number } = {}): BeatGrid {
  const durationSec = options.durationSec ?? 32;
  const bpm = options.bpm ?? 120;
  const samples = demoClickTrack(durationSec, bpm);
  return planBeatGrid({
    samples,
    sampleRate: 22050,
    durationSec,
    bpmHint: bpm,
    style: options.style,
    hybrid: options.hybrid,
  });
}

export async function readUpload(file: Blob): Promise<Uint8Array> {
  if (file.size > MAX_AUDIO_BYTES) throw new Error("Audio files can be up to 25 MB.");
  const name = "name" in file && typeof file.name === "string" ? file.name.toLowerCase() : "";
  const type = file.type.toLowerCase();
  const ok =
    /\.(mp3|wav|m4a|aac)$/.test(name) ||
    ["audio/mpeg", "audio/wav", "audio/x-wav", "audio/mp4", "audio/aac", "audio/x-m4a"].includes(type);
  if (!ok) throw new Error("Upload an MP3, WAV or M4A file.");
  return new Uint8Array(await file.arrayBuffer());
}

export async function loadWorkerAnalysis(jsonPath: string): Promise<BeatGrid | null> {
  try {
    const parsed = JSON.parse(await readFile(jsonPath, "utf8")) as BeatGrid;
    if (!parsed || !Array.isArray(parsed.beats) || !Array.isArray(parsed.shots)) return null;
    return parsed;
  } catch {
    return null;
  }
}
