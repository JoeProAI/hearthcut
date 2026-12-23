import { GIFEncoder, applyPalette, quantize } from "gifenc";

/** Browser looping GIF. `delayMs` is the per-frame hold; gifenc stores it in centiseconds. */
export function encodeLoopingGif(
  frames: Array<Uint8Array | Uint8ClampedArray>,
  width: number,
  height: number,
  delayMs = 80,
): Uint8Array {
  if (frames.length === 0) throw new Error("A looping GIF needs at least one frame.");
  if (width < 2 || height < 2) throw new Error("GIF frames must be at least 2×2.");
  const gif = GIFEncoder();
  for (const [i, frame] of frames.entries()) {
    // Round elapsed time so quantization never accumulates over a loop.
    const delay = 10 * (Math.round(((i + 1) * delayMs) / 10) - Math.round((i * delayMs) / 10));
    const palette = quantize(frame, 256, { format: "rgb565" });
    const index = applyPalette(frame, palette, "rgb565");
    gif.writeFrame(index, width, height, { palette, delay, repeat: 0 });
  }
  gif.finish();
  return gif.bytes();
}
