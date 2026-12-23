import { duration, FPS, type Plan } from "../../lib/takes";
import { paint, type Frame, type Look } from "./media";

// Encode exactly the frames on the preview monitor without a screen recording.
export async function previewVideo(frames: Frame[], plan: Plan, index: number, look: Look) {
  const { BufferTarget, CanvasSource, Output, Mp4OutputFormat, WebMOutputFormat, canEncodeVideo } =
    await import("mediabunny");
  const source = document.createElement("canvas");
  paint(source, frames, plan, index, 0, look);
  const canvas = document.createElement("canvas");
  // AVC needs even dimensions. Keep the composition within one pixel.
  canvas.width = source.width + (source.width % 2);
  canvas.height = source.height + (source.height % 2);
  const ctx = canvas.getContext("2d")!;
  const options = { width: canvas.width, height: canvas.height, frameRate: FPS, bitrate: 1200000 };
  const avc = await canEncodeVideo("avc", options);
  if (!avc && !(await canEncodeVideo("vp9", options))) throw Error("Unsupported encoder");
  const output = new Output({
    target: new BufferTarget(),
    format: avc ? new Mp4OutputFormat() : new WebMOutputFormat(),
  });
  const video = new CanvasSource(canvas, { codec: avc ? "avc" : "vp9", bitrate: options.bitrate });
  output.addVideoTrack(video, { frameRate: FPS });
  await output.start();
  try {
    const count = Math.max(1, Math.round(duration(plan.beats) * FPS));
    for (let i = 0; i < count; i++) {
      paint(source, frames, plan, index, i / FPS, look);
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      await video.add(i / FPS, 1 / FPS);
    }
    await output.finalize();
    const ext = avc ? "mp4" : "webm";
    return { blob: new Blob([output.target.buffer!], { type: "video/" + ext }), ext };
  } catch (error) {
    await output.cancel().catch(() => {});
    throw error;
  }
}
