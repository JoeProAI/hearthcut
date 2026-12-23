import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { demoClickTrack, planBeatGrid } from "./beat-grid";
import {
  analysisFromSamples,
  decodeWav,
  extractAllowlistedAudioUrl,
  isSongAnalysis,
  looksLikeAudio,
  looksLikeHtml,
  type SongAnalysis,
} from "./song-decode";
import { MAX_AUDIO_BYTES, type BeatGrid } from "./song-video";
import { SUNO_LOCKED_MESSAGE } from "./song-upload";

export { SUNO_LOCKED_MESSAGE };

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

function songIdFromPage(url: URL): string | null {
  const match = url.pathname.match(/\/song\/([a-zA-Z0-9-]{8,80})/);
  return match?.[1] ?? null;
}

async function downloadAllowlisted(start: URL): Promise<{ bytes: Uint8Array; url: URL; contentType: string }> {
  let current = start;
  for (let hop = 0; hop < 4; hop += 1) {
    const response = await fetch(current, {
      method: "GET",
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
      headers: { Accept: "audio/*,application/json,text/html" },
    });
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get("location");
      if (!next) throw new Error("Suno redirected without a location.");
      const resolved = allowedSunoUrl(new URL(next, current).toString());
      if (!resolved) throw new Error("Suno redirected off the allowlist.");
      current = resolved;
      continue;
    }
    if (!response.ok) throw new Error(SUNO_LOCKED_MESSAGE);
    const length = Number(response.headers.get("content-length") || 0);
    if (length > MAX_AUDIO_BYTES) throw new Error("Suno audio is larger than 25 MB.");
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > MAX_AUDIO_BYTES) throw new Error("Suno audio is larger than 25 MB.");
    if (bytes.byteLength < 64) throw new Error("Suno returned an empty audio body.");
    return { bytes, url: current, contentType: response.headers.get("content-type") || "" };
  }
  throw new Error("Too many Suno redirects.");
}

export async function fetchSunoAudio(value: string): Promise<{ bytes: Uint8Array; label: string }> {
  const start = allowedSunoUrl(value);
  if (!start) throw new Error("Paste a https Suno song or CDN URL.");
  const pageId = songIdFromPage(start);
  const candidates = [start];
  if (pageId) {
    for (const host of ["cdn1.suno.ai", "cdn2.suno.ai"]) {
      const cdn = allowedSunoUrl(`https://${host}/${pageId}.mp3`);
      if (cdn) candidates.push(cdn);
    }
  }
  let lastError: Error | null = null;
  for (const candidate of candidates) {
    try {
      const downloaded = await downloadAllowlisted(candidate);
      if (looksLikeAudio(downloaded.bytes)) return { bytes: downloaded.bytes, label: downloaded.url.hostname };
      if (looksLikeHtml(downloaded.bytes) || downloaded.contentType.includes("html") || downloaded.contentType.includes("json")) {
        const html = new TextDecoder().decode(downloaded.bytes);
        const found = extractAllowlistedAudioUrl(html, allowedSunoUrl);
        if (found) {
          const audio = await downloadAllowlisted(new URL(found));
          if (looksLikeAudio(audio.bytes)) return { bytes: audio.bytes, label: audio.url.hostname };
        }
      }
      lastError = new Error(SUNO_LOCKED_MESSAGE);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(SUNO_LOCKED_MESSAGE);
    }
  }
  if (lastError && /larger than 25 MB|empty audio|Too many Suno|redirected/i.test(lastError.message)) {
    throw lastError;
  }
  throw new Error(SUNO_LOCKED_MESSAGE);
}

export async function decodeAudio(bytes: Uint8Array): Promise<{ samples: Float32Array; sampleRate: number; durationSec: number }> {
  if (looksLikeHtml(bytes)) throw new Error("That file is a web page, not audio.");
  const tag = String.fromCharCode(bytes[0] ?? 0, bytes[1] ?? 0, bytes[2] ?? 0, bytes[3] ?? 0);
  if (tag === "RIFF") return decodeWav(bytes);
  throw new Error("Decode MP3 or M4A in the browser, then send the beat analysis.");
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

export function wavBytes(durationSec = 32, bpm = 120): Uint8Array {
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
  return new Uint8Array(buffer);
}

export async function analyzeSongBytes(
  bytes: Uint8Array,
  options: { style?: string; hybrid?: boolean; label?: string } = {},
): Promise<BeatGrid> {
  const decoded = await decodeAudio(bytes);
  const analysis = analysisFromSamples(decoded.samples, decoded.sampleRate);
  return planFromAnalysis(analysis, options);
}

export function planFromAnalysis(
  analysis: SongAnalysis,
  options: { style?: string; hybrid?: boolean } = {},
): BeatGrid {
  if (!isSongAnalysis(analysis)) throw new Error("Beat analysis is incomplete.");
  return planBeatGrid({
    durationSec: analysis.durationSec,
    beats: analysis.beats,
    bpmHint: analysis.bpm,
    energy: analysis.energy,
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
  if (file.size > 4 * 1024 * 1024) {
    throw new Error("Files over 4 MB must be decoded in the browser or uploaded to studio storage.");
  }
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

export async function writeTempAudio(bytes: Uint8Array, hint = "track.wav"): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "song-audio-"));
  const source = path.join(dir, hint.replace(/[^a-zA-Z0-9._-]/g, "") || "track.wav");
  await writeFile(source, bytes);
  return source;
}

export async function removeTempAudio(file: string): Promise<void> {
  await rm(path.dirname(file), { recursive: true, force: true });
}
