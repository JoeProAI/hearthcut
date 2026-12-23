import { rate, scores, type compose } from "./score";
export function direction(text: string, fallback = 0) {
  const style = /trap|808|drill|hip hop|heavy bass/i.test(text)
    ? 3
    : /lo[ -]?fi|jazzy|dusty|laid back|study/i.test(text)
      ? 1
      : /cinema|piano|orchestr|strings|ambient|emotional/i.test(text)
        ? 2
        : /synth|disco|dance|electro|pop/i.test(text)
          ? 0
          : fallback;
  const match = text.match(/\b(\d{2,3})\s*bpm\b/i);
  const bpm = match ? Number(match[1]) : scores[style].bpm;
  return { style, bpm: Math.min(170, Math.max(60, bpm)) };
}
export function highlight(values: number[], seconds: number) {
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  const peak = values.indexOf(Math.max(...values));
  if (!Number.isFinite(avg) || peak < 0) throw Error("No video to analyze");
  return {
    mood:
      avg > 32
        ? "Fast, energetic electronic pop"
        : avg > 12
          ? "Laid back lo fi groove"
          : "Slow cinematic piano and strings",
    drop: values[peak] < 3 ? 0 : Math.round((((peak + 1) * seconds) / (values.length + 1)) * 100) / 100,
  };
}
// The footage stays on the device. Sample only the portion the track will cover.
export async function analyzeVideo(
  clips: { start: number; end: number; inPoint: number; url?: string }[],
  start: number,
  seconds: number,
  signal: AbortSignal,
) {
  const span = Math.min(seconds, (clips.at(-1)?.end ?? 0) - start);
  if (span < 0.5) throw Error("Place video under this part of the soundtrack first.");
  const video = document.createElement("video"),
    canvas = document.createElement("canvas");
  canvas.width = 48;
  canvas.height = 27;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.crossOrigin = "anonymous";
  function wait(event: string) {
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(fail, 6000);
      function clean() {
        clearTimeout(timer);
        video.removeEventListener(event, ok);
        video.removeEventListener("error", fail);
        signal.removeEventListener("abort", fail);
      }
      function ok() {
        clean();
        resolve();
      }
      function fail() {
        clean();
        reject(Error("Could not read this clip. Choose the drop time manually."));
      }
      video.addEventListener(event, ok);
      video.addEventListener("error", fail);
      signal.addEventListener("abort", fail);
    });
  }
  let last: Uint8ClampedArray | undefined,
    src = "";
  const values: number[] = [],
    count = Math.min(80, Math.max(8, Math.ceil(span * 4)));
  try {
    for (let i = 0; i < count; i++) {
      signal.throwIfAborted();
      const t = start + (i * span) / count;
      const clip = clips.find((c) => c.start <= t && t < c.end);
      if (!clip?.url) throw Error("Choose a video file to analyze.");
      if (src !== clip.url) {
        src = clip.url;
        video.src = src;
        await wait("loadeddata");
      }
      const at = clip.inPoint + t - clip.start;
      if (Math.abs(video.currentTime - at) > 0.001) {
        video.currentTime = at;
        await wait("seeked");
      }
      context.drawImage(video, 0, 0, 48, 27);
      const pixels = context.getImageData(0, 0, 48, 27).data;
      if (last) {
        let total = 0;
        for (let k = 0; k < pixels.length; k += 4) total += Math.abs(last[k + 1] - pixels[k + 1]);
        values.push(total / (48 * 27));
      }
      last = pixels;
    }
    return highlight(values, span);
  } finally {
    video.removeAttribute("src");
    video.load();
  }
}
// Pull the music down briefly, then layer a short sub kick exactly on the cue.
export function accent(score: ReturnType<typeof compose>, at: number) {
  if (at <= 0 || at >= score.left.length / rate) return score;
  const start = Math.round(at * rate);
  for (
    let i = Math.max(0, start - Math.round(0.6 * rate));
    i < Math.min(score.left.length, start + Math.round(0.4 * rate));
    i++
  ) {
    const t = (i - start) / rate;
    const gain = t < 0 ? 1 - 0.62 * (1 + t / 0.6) : 1 - 0.2 * Math.exp(-10 * t);
    const kick =
      t < 0 ? 0 : 0.47 * Math.sin(2 * Math.PI * (47 * t + 2.1 * (1 - Math.exp(-45 * t)))) * Math.exp(-12 * t);
    for (const channel of [score.left, score.right])
      channel[i] = Math.max(-0.99, Math.min(0.99, channel[i] * gain + kick));
  }
  score.beats = [...score.beats.filter((b) => Math.abs(b - at) > 0.07), at].sort((a, b) => a - b);
  return score;
}
