import { escapeDrawtext, shellQuote } from "./plan";

export const GIF_FPS = 12;
export const GIF_DELAY_MS = 1000 / GIF_FPS;
export const GIF_MAX_EDGE = 480;
export const DOLLAR_GIF_URL = "https://dollargif.com";
export const DOLLAR_GIF_LABEL = "Make a custom 6s darkroom GIF on DollarGIF";
export const DOLLAR_GIF_NOTE = "Film-lab loops from Joseph's darkroom. A 6 second print, made to order.";

const FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf";

export function clampGifSlice(
  playheadSec: number,
  requestedSec: number,
  programSec: number,
): { startSec: number; durationSec: number } {
  const program = Number.isFinite(programSec) ? Math.max(0, programSec) : 0;
  const requested = clamp(Number.isFinite(requestedSec) ? requestedSec : 3, 1, 6);
  if (program <= 0) return { startSec: 0, durationSec: 1 };
  const duration = Math.min(requested, program);
  const playhead = Number.isFinite(playheadSec) ? playheadSec : 0;
  const start = Math.min(Math.max(0, playhead), Math.max(0, program - duration));
  return { startSec: round3(start), durationSec: round3(duration) };
}

export function gifFrameSize(width: number, height: number): { w: number; h: number } {
  const safeW = Math.max(2, width);
  const safeH = Math.max(2, height);
  const scale = GIF_MAX_EDGE / Math.max(safeW, safeH);
  return {
    w: even(Math.max(2, Math.round(safeW * scale))),
    h: even(Math.max(2, Math.round(safeH * scale))),
  };
}

export function gifFfmpegScript(input: {
  startSec: number;
  durationSec: number;
  width: number;
  height: number;
  top?: string;
  bottom?: string;
  inputPath?: string;
  outputPath?: string;
}): string {
  const duration = clamp(input.durationSec, 0.1, 6);
  const width = even(Math.max(2, Math.round(input.width)));
  const height = even(Math.max(2, Math.round(input.height)));
  const filters = [`fps=${GIF_FPS}`, `scale=${width}:${height}:flags=lanczos`];
  const top = escapeDrawtext(input.top ?? "");
  const bottom = escapeDrawtext(input.bottom ?? "");
  if (top) filters.push(drawtext(top, "h*0.10"));
  if (bottom) filters.push(drawtext(bottom, "h*0.86"));
  filters.push("split[s0][s1]");
  const graph = `${filters.join(",")};[s0]palettegen=stats_mode=diff:max_colors=256[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle`;
  const inputPath = input.inputPath?.trim() || "inputs/v001.mp4";
  const outputPath = input.outputPath?.trim() || "output/reaction-loop.gif";
  const command = [
    "ffmpeg -y",
    `-ss ${round3(Math.max(0, input.startSec))}`,
    `-t ${round3(duration)}`,
    `-i ${shellQuote(inputPath)}`,
    `-filter_complex ${shellQuote(graph)}`,
    `-loop 0 ${shellQuote(outputPath)}`,
  ].join(" ");
  return `#!/bin/sh\n# HearthCut reaction loop. palettegen builds the color table. paletteuse paints the GIF.\n${command}\n`;
}

function drawtext(text: string, y: string): string {
  return `drawtext=fontfile=${FONT}:text='${text}':fontsize=28:fontcolor=0xF5F3EE:borderw=3:bordercolor=0x110E14:x=(w-text_w)/2:y=${y}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function even(value: number): number {
  return value % 2 === 0 ? value : value - 1;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}
