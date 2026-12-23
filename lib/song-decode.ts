import { detectBeats } from "./beats";
import { energyCurve, estimateBpm } from "./beat-grid";
import { MAX_SONG_SEC, MIN_SONG_SEC } from "./song-video";

export interface SongAnalysis {
  durationSec: number;
  sampleRate: number;
  beats: number[];
  energy: number[];
  bpm: number;
}

export function looksLikeHtml(bytes: Uint8Array): boolean {
  const head = new TextDecoder().decode(bytes.slice(0, 80)).trim().toLowerCase();
  return head.startsWith("<!doctype") || head.startsWith("<html") || head.startsWith("<head");
}

export function looksLikeAudio(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 12 || looksLikeHtml(bytes)) return false;
  const tag = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (tag === "RIFF" || tag === "OggS" || tag === "fLaC" || tag === "ID3") return true;
  if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) return true;
  const brand = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
  return brand === "ftyp";
}

export function decodeWav(bytes: Uint8Array): { samples: Float32Array; sampleRate: number; durationSec: number } {
  if (bytes.byteLength < 44) throw new Error("WAV file is too small.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (tag !== "RIFF" || String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) !== "WAVE") {
    throw new Error("Expected a WAV file.");
  }
  let offset = 12;
  let channels = 1;
  let sampleRate = 22050;
  let bits = 16;
  let dataOffset = -1;
  let dataSize = 0;
  while (offset + 8 <= bytes.byteLength) {
    const id = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
    const size = view.getUint32(offset + 4, true);
    if (id === "fmt ") {
      channels = view.getUint16(offset + 10, true);
      sampleRate = view.getUint32(offset + 12, true);
      bits = view.getUint16(offset + 22, true);
    } else if (id === "data") {
      dataOffset = offset + 8;
      dataSize = size;
      break;
    }
    offset += 8 + size + (size % 2);
  }
  if (dataOffset < 0 || bits !== 16 || channels < 1) throw new Error("WAV must be 16-bit PCM.");
  const frames = Math.floor(dataSize / (2 * channels));
  const samples = new Float32Array(frames);
  for (let frame = 0; frame < frames; frame += 1) {
    let sum = 0;
    for (let channel = 0; channel < channels; channel += 1) {
      sum += view.getInt16(dataOffset + (frame * channels + channel) * 2, true) / 32768;
    }
    samples[frame] = sum / channels;
  }
  return { samples, sampleRate, durationSec: frames / sampleRate };
}

export function resampleMono(samples: Float32Array, fromRate: number, toRate = 22050): Float32Array {
  if (fromRate === toRate) return samples;
  const length = Math.max(1, Math.round((samples.length * toRate) / fromRate));
  const out = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const source = (index * fromRate) / toRate;
    const left = Math.floor(source);
    const right = Math.min(samples.length - 1, left + 1);
    const mix = source - left;
    out[index] = (samples[left] ?? 0) * (1 - mix) + (samples[right] ?? 0) * mix;
  }
  return out;
}

export function analysisFromSamples(samples: Float32Array, sampleRate: number): SongAnalysis {
  const mono = resampleMono(samples, sampleRate, 22050);
  const durationSec = mono.length / 22050;
  if (durationSec < MIN_SONG_SEC) throw new Error(`Songs need at least ${MIN_SONG_SEC} seconds.`);
  if (durationSec > MAX_SONG_SEC) throw new Error(`Songs can be up to ${MAX_SONG_SEC} seconds.`);
  const beats = detectBeats(mono, 22050);
  return {
    durationSec: Math.round(durationSec * 1000) / 1000,
    sampleRate: 22050,
    beats,
    energy: energyCurve(mono, 22050),
    bpm: estimateBpm(beats),
  };
}

export function isSongAnalysis(value: unknown): value is SongAnalysis {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.durationSec === "number" &&
    record.durationSec >= MIN_SONG_SEC &&
    record.durationSec <= MAX_SONG_SEC &&
    typeof record.bpm === "number" &&
    Array.isArray(record.beats) &&
    record.beats.every((beat) => typeof beat === "number") &&
    Array.isArray(record.energy) &&
    record.energy.every((item) => typeof item === "number")
  );
}

export function extractAllowlistedAudioUrl(html: string, allow: (value: string) => URL | null): string | null {
  const matches = html.match(/https:\/\/[^"'\\\s>]+/g) ?? [];
  for (const match of matches) {
    const cleaned = match.replace(/&amp;/g, "&");
    if (!/\.(mp3|wav|m4a|aac)(\?|$)/i.test(cleaned) && !/cdn\d*\.suno\.ai|audiopipe\.suno\.ai/i.test(cleaned)) continue;
    if (allow(cleaned)) return cleaned;
  }
  return null;
}
