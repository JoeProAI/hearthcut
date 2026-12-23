import assert from "node:assert/strict";
import test from "node:test";
import { encodeLoopingGif } from "../engine/gif";
import { GIF_DELAY_MS, GIF_FPS, DOLLAR_GIF_LABEL, DOLLAR_GIF_NOTE, DOLLAR_GIF_URL, clampGifSlice, gifFfmpegScript, gifFrameSize } from "../lib/gif-script";

test("gif slice stays inside 1 to 6 seconds and slides back at the tail", () => {
  assert.deepEqual(clampGifSlice(1.25, 4, 8), { startSec: 1.25, durationSec: 4 });
  assert.deepEqual(clampGifSlice(7.2, 6, 8), { startSec: 2, durationSec: 6 });
  assert.deepEqual(clampGifSlice(0, 9, 5), { startSec: 0, durationSec: 5 });
  assert.deepEqual(clampGifSlice(0, 0.2, 8), { startSec: 0, durationSec: 1 });
});

test("gif frame size keeps an even 480 edge", () => {
  assert.deepEqual(gifFrameSize(1080, 1080), { w: 480, h: 480 });
  assert.deepEqual(gifFrameSize(1920, 1080), { w: 480, h: 270 });
  assert.deepEqual(gifFrameSize(1080, 1920), { w: 270, h: 480 });
});

test("ffmpeg gif command uses palettegen and paletteuse", () => {
  const script = gifFfmpegScript({
    startSec: 1.5,
    durationSec: 3,
    width: 480,
    height: 270,
    top: "HOLD",
    bottom: "the:cut",
    inputPath: "inputs/v002.mp4",
    outputPath: "output/reel-loop.gif",
  });
  assert.match(script, /palettegen=stats_mode=diff/);
  assert.match(script, /paletteuse=dither=bayer/);
  assert.match(script, /-loop 0 /);
  assert.match(script, /-ss 1\.5 /);
  assert.match(script, /-t 3 /);
  assert.match(script, /inputs\/v002\.mp4/);
  assert.match(script, /fps=12/);
  assert.match(script, /scale=480:270:flags=lanczos/);
  assert.match(script, /split\[s0\]\[s1\];\[s0\]palettegen/);
  assert.match(script, /HOLD/);
  assert.match(script, /the\\:cut/);
  assert.doesNotMatch(script, /\bAI\b/);
});

test("DollarGIF stays a darkroom storefront", () => {
  assert.equal(DOLLAR_GIF_URL, "https://dollargif.com");
  assert.match(DOLLAR_GIF_LABEL, /darkroom GIF on DollarGIF/);
  assert.match(DOLLAR_GIF_NOTE, /darkroom/);
  assert.doesNotMatch(`${DOLLAR_GIF_LABEL} ${DOLLAR_GIF_NOTE}`, /\bAI\b/i);
});

test("browser encoder writes a looping GIF89a", () => {
  const red = solid(4, 4, 220, 40, 32);
  const green = solid(4, 4, 200, 255, 46);
  const gif = encodeLoopingGif([red, green], 4, 4, 80);
  assert.equal(Buffer.from(gif.subarray(0, 6)).toString("ascii"), "GIF89a");
  assert.ok(Buffer.from(gif).includes(Buffer.from("NETSCAPE2.0")));
  assert.equal(gif[gif.length - 1], 0x3b);
  assert.ok(gif.length > 32);
});

function solid(width: number, height: number, r: number, g: number, b: number): Uint8ClampedArray {
  const frame = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < frame.length; i += 4) {
    frame[i] = r;
    frame[i + 1] = g;
    frame[i + 2] = b;
    frame[i + 3] = 255;
  }
  return frame;
}

test("quick export keeps three seconds after GIF timing quantization", () => {
  const frames = Array.from({length: 3 * GIF_FPS}, () => solid(4, 4, 255, 0, 0));
  const gif = Buffer.from(encodeLoopingGif(frames, 4, 4, GIF_DELAY_MS));
  let elapsed = 0;
  const control = Buffer.from([0x21, 0xf9, 4]);
  for (let i = gif.indexOf(control); i >= 0; i = gif.indexOf(control, i + 8)) elapsed += gif.readUInt16LE(i + 4);
  assert.equal(elapsed, 300);
});
