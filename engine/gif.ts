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
  for (const frame of frames) {
    const palette = quantize(frame, 256, { format: "rgb565" });
    const index = applyPalette(frame, palette, "rgb565");
    gif.writeFrame(index, width, height, { palette, delay: delayMs, repeat: 0 });
  }
  gif.finish();
  return gif.bytes();
}
